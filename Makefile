# VERA / ProofStake — one-command tasks
# Foundry must be on PATH (https://getfoundry.sh). Local demo uses anvil's default account.

ANVIL_RPC ?= http://127.0.0.1:8545
ANVIL_KEY ?= 0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80

.PHONY: test test-all anvil deploy-local demo-local deploy-testnet runtime dashboard

## --- contracts ---
test:                ## forge unit + integration tests (34)
	forge test

anvil:               ## start a local EVM
	anvil

deploy-local:        ## deploy + wire + seed all contracts to local anvil
	DEPLOYER_PRIVATE_KEY=$(ANVIL_KEY) forge script script/Deploy.s.sol:DeployScript \
		--broadcast --rpc-url $(ANVIL_RPC) -vv

demo-local:          ## run the full on-chain lifecycle (mandate->bond->violate->slash->claim->payout->amend->recover)
	DEMO=1 forge script script/Demo.s.sol:DemoScript \
		--broadcast --rpc-url $(ANVIL_RPC) -vv

deploy-testnet:      ## deploy to Mantle Sepolia (reads .env: MANTLE_SEPOLIA_RPC_URL + DEPLOYER_PRIVATE_KEY)
	@set -a; [ -f .env ] && . ./.env; set +a; \
	case "$$DEPLOYER_PRIVATE_KEY" in *PASTE*|"") echo "ERROR: set DEPLOYER_PRIVATE_KEY in .env first"; exit 1;; esac; \
	forge script script/Deploy.s.sol:DeployScript \
		--broadcast --rpc-url "$$MANTLE_SEPOLIA_RPC_URL" --private-key "$$DEPLOYER_PRIVATE_KEY" -vv

demo-testnet:        ## run the full lifecycle on Mantle Sepolia (single-actor, reads .env)
	@set -a; [ -f .env ] && . ./.env; set +a; \
	case "$$DEPLOYER_PRIVATE_KEY" in *PASTE*|"") echo "ERROR: set DEPLOYER_PRIVATE_KEY in .env first"; exit 1;; esac; \
	forge script script/DemoSepolia.s.sol:DemoSepoliaScript \
		--broadcast --rpc-url "$$MANTLE_SEPOLIA_RPC_URL" -vv

## --- off-chain ---
runtime:             ## build + run the agent loop (needs runtime/.env — see .env.example)
	cd runtime && npm install && npm run build && node dist/src/index.js

dashboard:           ## run the live dashboard (set NEXT_PUBLIC_* to point at a deployment)
	cd dashboard && npm install && npm run dev

test-all:            ## all 166 tests across contracts + runtime + dashboard
	forge test
	cd runtime && npm install && npm test
	cd dashboard && npm install && npm test
