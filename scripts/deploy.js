const hre = require("hardhat");

async function main() {
  const [deployer] = await hre.ethers.getSigners();

  console.log("Deploying contracts with the account:", deployer.address);
  console.log("Account balance:", (await hre.ethers.provider.getBalance(deployer.address)).toString());

  // Deploy IOTraderPrediction
  console.log("\nDeploying IOTraderPrediction...");
  const IOTraderPrediction = await hre.ethers.getContractFactory("IOTraderPrediction");
  const iotrader = await IOTraderPrediction.deploy();
  await iotrader.waitForDeployment();
  console.log("IOTraderPrediction deployed to:", iotrader.target);

  // Polygon USDT address
  const POLYGON_USDT = "0xc2132D05D31c914a87C6611C10748AEb04B58e8F";
  
  // Add USDT as supported token
  console.log("\nAdding USDT as supported token...");
  try {
    await iotrader.addSupportedToken(POLYGON_USDT);
    console.log("✅ USDT added successfully!");
    console.log(`   USDT Address: ${POLYGON_USDT}`);
  } catch (error) {
    console.log("⚠️  Could not add USDT automatically");
    console.log("   You can add it manually by calling:");
    console.log(`   iotrader.addSupportedToken("${POLYGON_USDT}")`);
  }

  console.log("\n=== Deployment Summary ===");
  console.log("IOTraderPrediction:", iotrader.target);
  console.log("\nSupported Tokens:");
  console.log(`  - USDT: ${POLYGON_USDT}`);
  console.log("\nTo add more payment tokens, call:");
  console.log(`  iotrader.addSupportedToken("TOKEN_CONTRACT_ADDRESS")`);
}

main()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error(error);
    process.exit(1);
  });
