#!/usr/bin/env bash
# Verifies the Jointly contracts (the fee vault, the factory and the wallet implementation) on the Elysium explorer (Blockscout).
#
#   OWNER=0x… ./script/verify.sh <vault> <jointly>
# The other constructor values default to what the deploy script used.
set -euo pipefail
cd "$(dirname "$0")/.."
VAULT=${1:?Usage: OWNER=0x… ./script/verify.sh <vault> <jointly>}
JOINTLY=${2:?}
OWNER=${OWNER:?Set OWNER to the owner (the deployer by default)}
TREASURY=${TREASURY:-$OWNER}
V=(--chain 99901 --verifier blockscout --verifier-url https://elysium.kinetiq.xyz/api/ --watch)
forge verify-contract "$VAULT" src/JointlyFeeVault.sol:JointlyFeeVault "${V[@]}" --constructor-args "$(cast abi-encode 'constructor(address,address)' "$OWNER" "$TREASURY")"
forge verify-contract "$JOINTLY" src/Jointly.sol:Jointly "${V[@]}" --constructor-args "$(cast abi-encode 'constructor(address,address,uint16)' "$OWNER" "$VAULT" "${FEE_BPS:-50}")"
IMPL=$(cast call "$JOINTLY" "implementation()(address)" --rpc-url https://rpc.elysium.kinetiq.xyz)
forge verify-contract "$IMPL" src/JointWallet.sol:JointWallet "${V[@]}"
