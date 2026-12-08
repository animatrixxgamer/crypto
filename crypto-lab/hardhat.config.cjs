/**
 * Minimal Hardhat config. Only used to run a local test chain:
 *
 *   npx hardhat node
 *
 * That gives 20 accounts, each with 10,000 fake ETH, on chain id 31337 at
 * http://127.0.0.1:8545. Nothing here is used for the Sepolia script.
 */
module.exports = {
  solidity: "0.8.24",
  networks: {
    hardhat: {
      chainId: 31337,
    },
  },
};
