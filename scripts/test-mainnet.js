/**
 * Script to interact with real mainnet contracts
 * 
 * Usage:
 *   npx hardhat run scripts/test-mainnet.js --network mainnet
 * 
 * Or with fork:
 *   FORK_MAINNET=true npx hardhat run scripts/test-mainnet.js
 */

const { ethers } = require("hardhat");

// Real Mainnet Addresses
const MAINNET_ADDRESSES = {
  ORACLES: {
    ETH_USD: "0x5f4eC3Df9cbd43714FE2740f5E3616155c5b8419",
    BTC_USD: "0xF4030086522a5bEEa4988F8cA5B36dbC97BeE88c",
  },
  TOKENS: {
    USDT: "0xdAC17F958D2ee523a2206206994597C13D831ec7",
    USDC: "0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48",
  },
};

const ORACLE_ABI = [
  "function latestRoundData() external view returns (uint80 roundId, int256 answer, uint256 startedAt, uint256 updatedAt, uint80 answeredInRound)",
  "function decimals() external view returns (uint8)",
  "function description() external view returns (string memory)",
];

async function main() {
  console.log("\n=== Testing with Real Mainnet Contracts ===\n");

  const [deployer] = await ethers.getSigners();
  console.log("Account:", deployer.address);
  console.log("Balance:", ethers.formatEther(await ethers.provider.getBalance(deployer.address)), "ETH\n");

  // Test Chainlink Oracle
  console.log("1. Reading Real Chainlink ETH/USD Price Feed...");
  const ethOracle = await ethers.getContractAt(ORACLE_ABI, MAINNET_ADDRESSES.ORACLES.ETH_USD);
  
  const [, price, , updatedAt] = await ethOracle.latestRoundData();
  const description = await ethOracle.description();
  const decimals = await ethOracle.decimals();

  console.log(`   Oracle: ${description}`);
  console.log(`   Price: $${Number(price) / 10 ** decimals}`);
  console.log(`   Last Updated: ${new Date(Number(updatedAt) * 1000).toISOString()}`);
  console.log(`   Decimals: ${decimals}\n`);

  // Deploy contract if not already deployed
  console.log("2. Deploying IOTraderPrediction contract...");
  const IOTraderPrediction = await ethers.getContractFactory("IOTraderPrediction");
  const iotrader = await IOTraderPrediction.deploy();
  await iotrader.waitForDeployment();
  console.log(`   Contract deployed at: ${iotrader.target}\n`);

  // Create market with real oracle
  console.log("3. Creating market with real Chainlink oracle...");
  const currentEthPrice = Number(price) / 10 ** decimals;
  const threshold = ethers.parseUnits(String(Math.floor(currentEthPrice) + 500), decimals);

  const tx = await iotrader.createMarket(
    `Will ETH reach $${(Number(threshold) / 10 ** decimals).toFixed(2)}?`,
    86400, // 1 day
    ethOracle.target,
    threshold,
    ethers.ZeroAddress
  );
  await tx.wait();
  
  const market = await iotrader.markets(1);
  console.log(`   Market ID: 1`);
  console.log(`   Question: Will ETH reach $${(Number(threshold) / 10 ** decimals).toFixed(2)}?`);
  console.log(`   Oracle: ${ethOracle.target}`);
  console.log(`   Threshold: $${(Number(threshold) / 10 ** decimals).toFixed(2)}\n`);

  // Test USDT if available
  console.log("4. Testing USDT token...");
  const ERC20_ABI = ["function balanceOf(address) external view returns (uint256)", "function symbol() external view returns (string)"];
  const usdt = await ethers.getContractAt(ERC20_ABI, MAINNET_ADDRESSES.TOKENS.USDT);
  const usdtBalance = await usdt.balanceOf(deployer.address);
  const usdtSymbol = await usdt.symbol();
  console.log(`   USDT Symbol: ${usdtSymbol}`);
  console.log(`   Your USDT Balance: ${Number(usdtBalance) / 1e6} USDT\n`);

  if (usdtBalance > 0) {
    // Add USDT support
    await iotrader.addSupportedToken(usdt.target);
    console.log("   ✅ USDT added as supported token\n");
  }

  console.log("✅ All tests completed successfully!");
  console.log(`\nContract Address: ${iotrader.target}`);
  console.log(`Market ID: 1`);
  console.log(`\nTo interact with the contract, use:`);
  console.log(`  iotrader = await ethers.getContractAt("IOTraderPrediction", "${iotrader.target}");`);
}

main()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error(error);
    process.exit(1);
  });

