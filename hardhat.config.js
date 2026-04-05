require("@nomicfoundation/hardhat-toolbox");

const PRIVATE_KEY = process.env.PRIVATE_KEY || "0x" + "00".repeat(32);

module.exports = {
  solidity: {
    version: "0.8.20",
    settings: { optimizer: { enabled: true, runs: 200 } },
  },
  networks: {
    autheo: {
      url: "https://testnet-rpc1.autheo.com",
      chainId: 785,
      accounts: [PRIVATE_KEY],
    },
  },
  etherscan: {
    apiKey: { autheo: "no-key" },
    customChains: [{
      network: "autheo",
      chainId: 785,
      urls: {
        apiURL: "https://testnet-explorer.autheo.com/api",
        browserURL: "https://testnet-explorer.autheo.com/",
      },
    }],
  },
};
