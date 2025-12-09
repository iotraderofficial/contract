const {
  time,
  loadFixture,
} = require("@nomicfoundation/hardhat-toolbox/network-helpers");
const { anyValue } = require("@nomicfoundation/hardhat-chai-matchers/withArgs");
const { expect } = require("chai");
const { ethers } = require("hardhat");

/**
 * Polygon Mainnet Integration Tests
 * 
 * These tests use REAL Polygon mainnet contracts:
 * - Real Chainlink Price Feeds on Polygon
 * - Real USDT (Tether) token on Polygon
 * - Real USDC token on Polygon
 * 
 * To run these tests:
 * 1. Set POLYGON_RPC_URL in .env file
 * 2. For fork testing: Set FORK_POLYGON=true in .env
 * 3. For live Polygon: Connect to polygon network
 */

describe("IOTraderPrediction - Polygon Mainnet Integration", function () {
  // REAL POLYGON MAINNET ADDRESSES
  const POLYGON_ADDRESSES = {
    // Chainlink Price Feed Oracles on Polygon
    ORACLES: {
      ETH_USD: "0xF9680D99D6C9589e2a93a78A04A279e509205945",
      BTC_USD: "0xc907E116054Ad103354f2D350FD2514433D57F6f",
      MATIC_USD: "0xAB594600376Ec9fD91F8e885dADF0CE036862dE0",
      LINK_USD: "0xd9FFdb71EbE7496cC440152d43986Aae0AB76665",
      DAI_USD: "0x4746DeC9e833A82EC7C2C1356372CcF2cfcD2F3D",
      USDC_USD: "0xfE4A8cc5b5B2366C1B58Bea3858e81843581b2F7",
      USDT_USD: "0x0A6513e40db6EB1b165753AD52E80663aeA50545",
    },
    // Real ERC20 Tokens on Polygon
    TOKENS: {
      USDT: "0xc2132D05D31c914a87C6611C10748AEb04B58e8F", // Tether USD (6 decimals)
      USDC: "0x2791Bca1f2de4661ED88A30C99A7a9449Aa84174", // USD Coin (6 decimals)
      DAI: "0x8f3Cf7ad23Cd3CaDbD9735AFf958023239c6A063", // DAI Stablecoin (18 decimals)
      WETH: "0x7ceB23fD6bC0adD59E62ac25578270cFf1b9f619", // Wrapped Ether (18 decimals)
      MATIC: ethers.ZeroAddress, // Native token
    },
    // Common addresses for testing
    WHALES: {
      USDT_WHALE: "0x0d0707963952f2fBA59dD06f2b425ace40b492Fe",
      USDC_WHALE: "0xf89d7b9c864f589bbF53a82105107622B35EaA40",
    },
  };

  // AggregatorV3Interface ABI (minimal)
  const ORACLE_ABI = [
    "function latestRoundData() external view returns (uint80 roundId, int256 answer, uint256 startedAt, uint256 updatedAt, uint80 answeredInRound)",
    "function decimals() external view returns (uint8)",
    "function description() external view returns (string memory)",
  ];

  // ERC20 ABI (minimal)
  const ERC20_ABI = [
    "function balanceOf(address account) external view returns (uint256)",
    "function transfer(address to, uint256 amount) external returns (bool)",
    "function approve(address spender, uint256 amount) external returns (bool)",
    "function decimals() external view returns (uint8)",
    "function symbol() external view returns (string)",
  ];

  async function deployFixture() {
    const [owner, user1, user2, user3] = await ethers.getSigners();

    // Deploy IOTraderPrediction
    const IOTraderPrediction = await ethers.getContractFactory("IOTraderPrediction");
    const iotrader = await IOTraderPrediction.deploy();

    // Get real Chainlink oracles on Polygon
    const ethUsdOracle = await ethers.getContractAt(
      ORACLE_ABI,
      POLYGON_ADDRESSES.ORACLES.ETH_USD
    );
    const btcUsdOracle = await ethers.getContractAt(
      ORACLE_ABI,
      POLYGON_ADDRESSES.ORACLES.BTC_USD
    );
    const maticUsdOracle = await ethers.getContractAt(
      ORACLE_ABI,
      POLYGON_ADDRESSES.ORACLES.MATIC_USD
    );

    // Get real ERC20 tokens on Polygon
    const usdt = await ethers.getContractAt(ERC20_ABI, POLYGON_ADDRESSES.TOKENS.USDT);
    const usdc = await ethers.getContractAt(ERC20_ABI, POLYGON_ADDRESSES.TOKENS.USDC);

    return {
      iotrader,
      ethUsdOracle,
      btcUsdOracle,
      maticUsdOracle,
      usdt,
      usdc,
      owner,
      user1,
      user2,
      user3,
    };
  }

  describe("Real Chainlink Oracle Integration (Polygon)", function () {
    it("Should read real ETH/USD price from Chainlink on Polygon", async function () {
      const { ethUsdOracle } = await loadFixture(deployFixture);

      const [, price, , updatedAt] = await ethUsdOracle.latestRoundData();

      // Verify price is valid
      expect(price).to.be.gt(0);
      expect(updatedAt).to.be.gt(0);

      // Check price is recent (within last 2 hours for fork testing)
      const currentTime = Number(await time.latest());
      const updateTime = Number(updatedAt);
      // Allow for fork time differences
      const timeDiff = currentTime >= updateTime ? currentTime - updateTime : 0;
      expect(timeDiff).to.be.lt(7200);

      console.log(`\n✅ Real ETH/USD Price on Polygon: $${Number(price) / 1e8}`);
      console.log(`   Last updated: ${new Date(Number(updatedAt) * 1000).toISOString()}`);
    });

    it("Should read real BTC/USD price from Chainlink on Polygon", async function () {
      const { btcUsdOracle } = await loadFixture(deployFixture);

      const [, price, , updatedAt] = await btcUsdOracle.latestRoundData();

      expect(price).to.be.gt(0);
      expect(updatedAt).to.be.gt(0);

      console.log(`\n✅ Real BTC/USD Price on Polygon: $${Number(price) / 1e8}`);
    });

    it("Should read real MATIC/USD price from Chainlink on Polygon", async function () {
      const { maticUsdOracle } = await loadFixture(deployFixture);

      const [, price, , updatedAt] = await maticUsdOracle.latestRoundData();

      expect(price).to.be.gt(0);
      expect(updatedAt).to.be.gt(0);

      console.log(`\n✅ Real MATIC/USD Price: $${Number(price) / 1e8}`);
    });

    it("Should get oracle decimals", async function () {
      const { ethUsdOracle } = await loadFixture(deployFixture);
      const decimals = await ethUsdOracle.decimals();
      expect(decimals).to.equal(8);
    });

    it("Should get oracle description", async function () {
      const { ethUsdOracle } = await loadFixture(deployFixture);
      const description = await ethUsdOracle.description();
      expect(description).to.include("ETH");
      console.log(`\n✅ Oracle Description: ${description}`);
    });
  });

  describe("Create Market with Real Chainlink Oracle (Polygon)", function () {
    it("Should create market using real ETH/USD oracle on Polygon", async function () {
      const { iotrader, ethUsdOracle } = await loadFixture(deployFixture);

      // Get current ETH price
      const [, currentPrice] = await ethUsdOracle.latestRoundData();
      const currentEthPrice = Number(currentPrice) / 1e8;
      
      // Create market with threshold above current price
      const threshold = ethers.parseUnits(String(Math.floor(currentEthPrice) + 1000), 8);

      await expect(
        iotrader.createMarket(
          `Will ETH reach $${(Number(threshold) / 1e8).toFixed(2)}?`,
          86400, // 1 day
          ethUsdOracle.target,
          threshold,
          ethers.ZeroAddress
        )
      )
        .to.emit(iotrader, "MarketCreated");

      const market = await iotrader.markets(1);
      expect(market.oracle.toLowerCase()).to.equal(
        ethUsdOracle.target.toLowerCase()
      );
      expect(market.threshold).to.equal(threshold);

      console.log(`\n✅ Market created with real Chainlink oracle on Polygon`);
      console.log(`   Current ETH Price: $${currentEthPrice.toFixed(2)}`);
      console.log(`   Market Threshold: $${(Number(threshold) / 1e8).toFixed(2)}`);
    });

    it("Should create market using real MATIC/USD oracle", async function () {
      const { iotrader, maticUsdOracle } = await loadFixture(deployFixture);

      const [, currentPrice] = await maticUsdOracle.latestRoundData();
      const threshold = currentPrice + ethers.parseUnits("1", 8); // $1 above current

      await iotrader.createMarket(
        "Will MATIC reach $2?",
        86400,
        maticUsdOracle.target,
        threshold,
        ethers.ZeroAddress
      );

      const market = await iotrader.markets(1);
      expect(market.oracle.toLowerCase()).to.equal(
        maticUsdOracle.target.toLowerCase()
      );
    });
  });

  describe("Market Settlement with Real Oracle (Polygon)", function () {
    it("Should settle market using real Chainlink price on Polygon", async function () {
      const { iotrader, ethUsdOracle, user1, user2 } = await loadFixture(deployFixture);

      // Get current price
      const [, currentPrice] = await ethUsdOracle.latestRoundData();
      const currentEthPrice = Number(currentPrice) / 1e8;

      // Create market with threshold below current price (YES should win)
      const threshold = ethers.parseUnits(String(Math.floor(currentEthPrice) - 100), 8);

      await iotrader.createMarket(
        "Test Market",
        60, // 1 minute
        ethUsdOracle.target,
        threshold,
        ethers.ZeroAddress
      );

      // Place bets
      await iotrader.connect(user1).betOnMarket(1, true, {
        value: ethers.parseEther("0.1"),
      });
      await iotrader.connect(user2).betOnMarket(1, false, {
        value: ethers.parseEther("0.1"),
      });

      // Close market
      await time.increase(61);
      await iotrader.closeMarket(1);

      // Settle using real oracle
      await expect(iotrader.settleMarket(1))
        .to.emit(iotrader, "MarketSettled");

      const market = await iotrader.markets(1);
      expect(market.state).to.equal(2); // Settled

      // Verify outcome
      const [, settledPrice] = await ethUsdOracle.latestRoundData();
      const expectedOutcome = settledPrice >= threshold;
      expect(market.outcomeYes).to.equal(expectedOutcome);

      console.log(`\n✅ Market settled with real Chainlink price on Polygon`);
      console.log(`   Threshold: $${(Number(threshold) / 1e8).toFixed(2)}`);
      console.log(`   Final Price: $${(Number(settledPrice) / 1e8).toFixed(2)}`);
      console.log(`   Outcome: ${market.outcomeYes ? "YES" : "NO"} won`);
    });
  });

  describe("Real USDT Token Integration (Polygon)", function () {
    it("Should read USDT balance from Polygon", async function () {
      const { usdt, user1 } = await loadFixture(deployFixture);

      // Try to get balance (will be 0 if user has no USDT, but should not revert)
      const balance = await usdt.balanceOf(user1.address);
      expect(balance).to.be.gte(0);

      const decimals = await usdt.decimals();
      expect(decimals).to.equal(6);

      const symbol = await usdt.symbol();
      expect(symbol).to.include("USDT"); // May be "USDT" or "USDT0"

      console.log(`\n✅ USDT Token Info on Polygon:`);
      console.log(`   Symbol: ${symbol}`);
      console.log(`   Decimals: ${decimals}`);
      console.log(`   User Balance: ${Number(balance) / 1e6} USDT`);
    });

    it("Should add USDT as supported token", async function () {
      const { iotrader, usdt, owner } = await loadFixture(deployFixture);

      await iotrader.connect(owner).addSupportedToken(usdt.target);

      expect(await iotrader.supportedTokens(usdt.target)).to.equal(true);
      console.log(`\n✅ USDT added as supported token on Polygon`);
    });

    it("Should create market with USDT payment token on Polygon", async function () {
      const { iotrader, ethUsdOracle, usdt, owner } = await loadFixture(deployFixture);

      // Add USDT
      await iotrader.connect(owner).addSupportedToken(usdt.target);

      const threshold = ethers.parseUnits("5000", 8);

      await expect(
        iotrader.createMarket(
          "Test Market with USDT",
          86400,
          ethUsdOracle.target,
          threshold,
          usdt.target
        )
      )
        .to.emit(iotrader, "MarketCreated")
        .withArgs(1, "Test Market with USDT", anyValue, owner.address, usdt.target);

      const market = await iotrader.markets(1);
      expect(market.paymentToken.toLowerCase()).to.equal(usdt.target.toLowerCase());
    });
  });

  describe("Real USDT Betting on Polygon", function () {
    it("Should allow betting with USDT if user has balance", async function () {
      const { iotrader, ethUsdOracle, usdt, owner, user1 } = await loadFixture(deployFixture);

      // Add USDT
      await iotrader.connect(owner).addSupportedToken(usdt.target);

      // Create market
      await iotrader.createMarket(
        "Test Market",
        86400,
        ethUsdOracle.target,
        ethers.parseUnits("5000", 8),
        usdt.target
      );

      // Check user balance
      const userBalance = await usdt.balanceOf(user1.address);
      console.log(`\n   User USDT Balance on Polygon: ${Number(userBalance) / 1e6} USDT`);

      if (userBalance > 0) {
        // User has USDT, test betting
        const betAmount = userBalance > ethers.parseUnits("100", 6)
          ? ethers.parseUnits("100", 6)
          : userBalance / 2n;

        await usdt.connect(user1).approve(iotrader.target, betAmount);

        await expect(
          iotrader.connect(user1).betOnMarketWithToken(1, true, betAmount)
        )
          .to.emit(iotrader, "MarketBetPlaced");

        console.log(`\n✅ Successfully bet ${Number(betAmount) / 1e6} USDT on Polygon`);
      } else {
        console.log(`\n⚠️  User has no USDT - skipping betting test`);
        console.log(`   To test USDT betting, fund user1 address with USDT on Polygon`);
      }
    });
  });

  describe("Price Prediction with Real Oracle (Polygon)", function () {
    it("Should open long prediction using real Chainlink price on Polygon", async function () {
      const { iotrader, ethUsdOracle, user1 } = await loadFixture(deployFixture);

      // Get current price and set target above it
      const [, currentPrice] = await ethUsdOracle.latestRoundData();
      const targetPrice = currentPrice + ethers.parseUnits("100", 8);

      await expect(
        iotrader.connect(user1).openLongPrediction(
          targetPrice,
          3600, // 1 hour
          2, // 2x leverage
          ethUsdOracle.target,
          ethers.ZeroAddress,
          { value: ethers.parseEther("0.1") }
        )
      )
        .to.emit(iotrader, "PredictionOpened");

      const prediction = await iotrader.predictions(1);
      expect(prediction.isAbove).to.equal(true);
      expect(prediction.oracle.toLowerCase()).to.equal(
        ethUsdOracle.target.toLowerCase()
      );

      console.log(`\n✅ Long prediction opened on Polygon`);
      console.log(`   Target Price: $${(Number(targetPrice) / 1e8).toFixed(2)}`);
    });

    it("Should settle prediction using real Chainlink price on Polygon", async function () {
      const { iotrader, ethUsdOracle, user1 } = await loadFixture(deployFixture);

      // Get current price
      const [, currentPrice] = await ethUsdOracle.latestRoundData();
      const currentEthPrice = Number(currentPrice) / 1e8;

      // Open long with target below current price (should win)
      const targetPrice = ethers.parseUnits(String(Math.floor(currentEthPrice) - 100), 8);

      await iotrader.connect(user1).openLongPrediction(
        targetPrice,
        60, // 1 minute
        2,
        ethUsdOracle.target,
        ethers.ZeroAddress,
        { value: ethers.parseEther("0.1") }
      );

      // Close and settle
      await time.increase(61);
      await iotrader.closePrediction(1);

      await expect(iotrader.settlePrediction(1))
        .to.emit(iotrader, "PredictionSettled");

      const prediction = await iotrader.predictions(1);
      expect(prediction.state).to.equal(2); // Settled

      console.log(`\n✅ Prediction settled with real Chainlink price on Polygon`);
      console.log(`   Won: ${prediction.won}`);
    });
  });

  describe("Multiple Oracle Feeds (Polygon)", function () {
    it("Should work with different Chainlink price feeds on Polygon", async function () {
      const { iotrader, owner } = await loadFixture(deployFixture);

      const oracles = [
        POLYGON_ADDRESSES.ORACLES.ETH_USD,
        POLYGON_ADDRESSES.ORACLES.BTC_USD,
        POLYGON_ADDRESSES.ORACLES.MATIC_USD,
      ];

      for (let i = 0; i < oracles.length; i++) {
        const oracle = await ethers.getContractAt(ORACLE_ABI, oracles[i]);
        const [, price] = await oracle.latestRoundData();
        const description = await oracle.description();

        await iotrader.createMarket(
          `Market ${i + 1} - ${description}`,
          86400,
          oracle.target,
          price + ethers.parseUnits("100", 8),
          ethers.ZeroAddress
        );

        console.log(`\n✅ Created market with ${description} on Polygon`);
        console.log(`   Price: $${Number(price) / 1e8}`);
      }

      expect(await iotrader.marketCount()).to.equal(oracles.length);
    });
  });
});

