/**
 * Script to interact with real Polygon mainnet contracts
 * 
 * Usage:
 *   npx hardhat run scripts/test-polygon.js --network polygon
 * 
 * Or with fork:
 *   FORK_POLYGON=true npx hardhat run scripts/test-polygon.js
 */

const { ethers } = require("hardhat");

// Real Polygon Mainnet Addresses
const POLYGON_ADDRESSES = {
  ORACLES: {
    ETH_USD: "0xF9680D99D6C9589e2a93a78A04A279e509205945",
    BTC_USD: "0xc907E116054Ad103354f2D350FD2514433D57F6f",
    MATIC_USD: "0xAB594600376Ec9fD91F8e885dADF0CE036862dE0",
  },
  TOKENS: {
    USDT: "0xc2132D05D31c914a87C6611C10748AEb04B58e8F",
    USDC: "0x2791Bca1f2de4661ED88A30C99A7a9449Aa84174",
  },
};

const ORACLE_ABI = [
  "function latestRoundData() external view returns (uint80 roundId, int256 answer, uint256 startedAt, uint256 updatedAt, uint80 answeredInRound)",
  "function decimals() external view returns (uint8)",
  "function description() external view returns (string memory)",
];

async function main() {
  console.log("\n=== Testing with Real Polygon Mainnet Contracts ===\n");

  const [deployer] = await ethers.getSigners();
  console.log("Account:", deployer.address);
  console.log("Balance:", ethers.formatEther(await ethers.provider.getBalance(deployer.address)), "MATIC\n");

  // Test Chainlink Oracle on Polygon
  console.log("1. Reading Real Chainlink ETH/USD Price Feed on Polygon...");
  const ethOracle = await ethers.getContractAt(ORACLE_ABI, POLYGON_ADDRESSES.ORACLES.ETH_USD);
  
  const [, price, , updatedAt] = await ethOracle.latestRoundData();
  const description = await ethOracle.description();
  const decimals = await ethOracle.decimals();

  console.log(`   Oracle: ${description}`);
  console.log(`   Price: $${Number(price) / 10 ** decimals}`);
  console.log(`   Last Updated: ${new Date(Number(updatedAt) * 1000).toISOString()}`);
  console.log(`   Decimals: ${decimals}\n`);

  // Test MATIC/USD oracle
  console.log("2. Reading Real Chainlink MATIC/USD Price Feed...");
  const maticOracle = await ethers.getContractAt(ORACLE_ABI, POLYGON_ADDRESSES.ORACLES.MATIC_USD);
  const [, maticPrice] = await maticOracle.latestRoundData();
  console.log(`   MATIC Price: $${Number(maticPrice) / 10 ** 8}\n`);

  // Deploy contract if not already deployed
  console.log("3. Deploying IOTraderPrediction contract...");
  const IOTraderPrediction = await ethers.getContractFactory("IOTraderPrediction");
  const iotrader = await IOTraderPrediction.deploy();
  await iotrader.waitForDeployment();
  console.log(`   Contract deployed at: ${iotrader.target}\n`);

  // Create market with real oracle
  console.log("4. Creating market with real Chainlink oracle on Polygon...");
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

  // Test USDT on Polygon
  console.log("5. Testing USDT token on Polygon...");
  const ERC20_ABI = ["function balanceOf(address) external view returns (uint256)", "function symbol() external view returns (string)"];
  const usdt = await ethers.getContractAt(ERC20_ABI, POLYGON_ADDRESSES.TOKENS.USDT);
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
  console.log(`Network: Polygon Mainnet`);
  console.log(`\nTo interact with the contract, use:`);
  console.log(`  iotrader = await ethers.getContractAt("IOTraderPrediction", "${iotrader.target}");`);
}

main()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error(error);
    process.exit(1);
  });

