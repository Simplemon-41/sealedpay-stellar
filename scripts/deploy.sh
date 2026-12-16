#!/usr/bin/env bash
set -euo pipefail
export PATH="$HOME/.cargo/bin:$HOME/.local/bin:$PATH"
cd "$(dirname "$0")/.."

command -v stellar >/dev/null || {
  curl -fsSL -o /tmp/stellar.tar.gz https://github.com/stellar/stellar-cli/releases/download/v28.1.0/stellar-cli-28.1.0-x86_64-unknown-linux-gnu.tar.gz
  mkdir -p "$HOME/.local/bin" && tar --no-same-owner -xzf /tmp/stellar.tar.gz -C "$HOME/.local/bin"
}
command -v cargo >/dev/null || curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh -s -- -y --profile minimal
rustup target add wasm32v1-none
command -v pnpm >/dev/null || npm i -g pnpm@10
pnpm install --no-frozen-lockfile

[ -d oz ] || git clone --depth 1 --branch v0.8.0 https://github.com/OpenZeppelin/stellar-contracts.git oz
cd oz
for e in verifier auditor allowlist-policy compliant-token factory; do
  stellar contract build --package confidential-$e-example
done
stellar network use testnet
for k in feepayer admin issuer employer alice bob carol; do
  stellar keys generate $k --fund || stellar keys fund $k || true
done
stellar keys use feepayer
ASSET=CONF:$(stellar keys address issuer)
stellar contract asset deploy --asset $ASSET --alias underlying || true
stellar contract deploy --alias verifier --wasm target/wasm32v1-none/release/confidential_verifier_example.wasm -- --admin admin --manager admin
register_vk() {
  stellar contract invoke --id verifier --source admin -- register_verification_key --circuit_type "$2" --verification_key-file-path "packages/confidential/circuits/vks/$1.vk.bin" --operator admin
}
register_vk register 0; register_vk withdraw 1; register_vk transfer 2
register_vk spender_transfer 3; register_vk set_spender 4; register_vk clawback 100
stellar contract deploy --alias auditor --wasm target/wasm32v1-none/release/confidential_auditor_example.wasm -- --admin admin --manager admin
cd ..
AUDITOR_POINT=$(node scripts/auditor-key.mjs)
cd oz
stellar contract invoke --id auditor --source admin -- register_key --auditor_id 0 --point $AUDITOR_POINT --operator admin
TOKEN_WASM_HASH=$(stellar contract upload --wasm target/wasm32v1-none/release/confidential_compliant_token_example.wasm)
ALLOWLIST_WASM_HASH=$(stellar contract upload --wasm target/wasm32v1-none/release/confidential_allowlist_policy_example.wasm)
stellar contract deploy --alias confidential-factory --wasm target/wasm32v1-none/release/confidential_factory_example.wasm -- --token_wasm_hash $TOKEN_WASM_HASH --allowlist_wasm_hash $ALLOWLIST_WASM_HASH
ALLOWLIST_ADDRESS=$(stellar contract invoke --id confidential-factory -- predict_allowlist_address --admin admin --manager admin --salt 0 | tr -d '"')
TOKEN_ADDRESS=$(stellar contract invoke --id confidential-factory -- predict_token_address --admin admin --underlying_asset underlying --verifier verifier --auditor auditor --compliance "{\"policy\": \"$ALLOWLIST_ADDRESS\", \"sac_passthrough\": true}" --salt 0 | tr -d '"')
stellar contract invoke --id confidential-factory -- deploy_allowlist_and_token --policy_admin admin --policy_manager admin --token_admin admin --underlying_asset underlying --verifier verifier --auditor auditor --sac_passthrough true --salt 0
stellar contract alias add allowlist --id $ALLOWLIST_ADDRESS
stellar contract alias add confidential-token --id $TOKEN_ADDRESS
for role in freezer config_manager clawback; do
  stellar contract invoke --id confidential-token --source admin -- grant_role --account admin --role $role --caller admin
done
for h in employer alice bob carol; do
  stellar contract invoke --id allowlist --source admin -- allow --account $h --operator admin
  stellar tx new change-trust --source $h --line $ASSET
done
stellar contract invoke --id underlying --source issuer -- mint --to employer --amount 100000000000
VERIFIER=$(stellar contract alias show verifier); AUDITOR=$(stellar contract alias show auditor); UNDERLYING=$(stellar contract alias show underlying)
EMPLOYER_SECRET=$(stellar keys show employer); ALICE_SECRET=$(stellar keys show alice)
BOB_SECRET=$(stellar keys show bob); CAROL_SECRET=$(stellar keys show carol)
cd ..
FROM_LEDGER=$(curl -s -X POST -H 'content-type: application/json' -d '{"jsonrpc":"2.0","id":1,"method":"getLatestLedger"}' https://soroban-testnet.stellar.org | python3 -c 'import sys,json; print(json.load(sys.stdin)["result"]["sequence"])')
cat > deployment.json <<EOF
{"network":"testnet","asset":"$ASSET","fromLedger":$FROM_LEDGER,"contracts":{"token":"$TOKEN_ADDRESS","verifier":"$VERIFIER","auditor":"$AUDITOR","allowlist":"$ALLOWLIST_ADDRESS","underlying":"$UNDERLYING"}}
EOF
cat deployment.json
export EMPLOYER_SECRET ALICE_SECRET BOB_SECRET CAROL_SECRET
node scripts/payroll.mjs
echo "===DEPLOYMENT==="; cat deployment.json
echo "===PROOF==="; cat payroll-proof.json
