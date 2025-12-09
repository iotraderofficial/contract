/**
 * Script to add Polygon USDT as supported token
 * 
 * Usage:
 *   npx hardhat run scripts/add-usdt.js --network polygon
 * 
 * Or after deployment:
 *   npx hardhat run scripts/add-usdt.js --network polygon --contract-address YOUR_CONTRACT_ADDRESS
 */

const hre = require("hardhat");

// Polygon Mainnet Addresses
const POLYGON_USDT = "0xc2132D05D31c914a87C6611C10748AEb04B58e8F";
const POLYGON_USDC = "0x2791Bca1f2de4661ED88A30C99A7a9449Aa84174";

async function main() {
  const [deployer] = await hre.ethers.getSigners();
  
  console.log("Adding supported tokens...");
  console.log("Account:", deployer.address);
  console.log("Network:", hre.network.name, "\n");

  // Get contract address from command line or use default
  const contractAddress = process.env.CONTRACT_ADDRESS || process.argv.find(arg => arg.startsWith("--contract-address"))?.split("=")[1];
  
  if (!contractAddress) {
    console.log("❌ Error: Contract address required!");
    console.log("\nUsage:");
    console.log("  npx hardhat run scripts/add-usdt.js --network polygon --contract-address YOUR_CONTRACT_ADDRESS");
    console.log("\nOr set CONTRACT_ADDRESS environment variable:");
    console.log("  CONTRACT_ADDRESS=0x... npx hardhat run scripts/add-usdt.js --network polygon");
    process.exit(1);
  }

  // Get contract instance
  const IOTraderPrediction = await hre.ethers.getContractFactory("IOTraderPrediction");
  const iotrader = IOTraderPrediction.attach(contractAddress);

  console.log(`Contract Address: ${contractAddress}\n`);

  // Check if USDT is already supported
  const usdtSupported = await iotrader.supportedTokens(POLYGON_USDT);
  if (usdtSupported) {
    console.log("ℹ️  USDT is already supported");
  } else {
    console.log("Adding USDT...");
    try {
      const tx = await iotrader.addSupportedToken(POLYGON_USDT);
      await tx.wait();
      console.log("✅ USDT added successfully!");
      console.log(`   Transaction: ${tx.hash}`);
    } catch (error) {
      console.log("❌ Error adding USDT:", error.message);
      process.exit(1);
    }
  }

  // Check if USDC is already supported
  const usdcSupported = await iotrader.supportedTokens(POLYGON_USDC);
  if (usdcSupported) {
    console.log("ℹ️  USDC is already supported");
  } else {
    console.log("\nAdding USDC...");
    try {
      const tx = await iotrader.addSupportedToken(POLYGON_USDC);
      await tx.wait();
      console.log("✅ USDC added successfully!");
      console.log(`   Transaction: ${tx.hash}`);
    } catch (error) {
      console.log("❌ Error adding USDC:", error.message);
    }
  }

  // Verify
  console.log("\n=== Verification ===");
  console.log(`USDT Supported: ${await iotrader.supportedTokens(POLYGON_USDT)}`);
  console.log(`USDC Supported: ${await iotrader.supportedTokens(POLYGON_USDC)}`);
  console.log("\n✅ Done!");
}

main()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error(error);
    process.exit(1);
  });

