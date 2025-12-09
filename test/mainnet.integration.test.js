const {
  time,
  loadFixture,
} = require("@nomicfoundation/hardhat-toolbox/network-helpers");
const { anyValue } = require("@nomicfoundation/hardhat-chai-matchers/withArgs");
const { expect } = require("chai");
const { ethers } = require("hardhat");

/**
 * Mainnet Integration Tests
 * 
 * These tests use REAL mainnet contracts:
 * - Real Chainlink Price Feeds
 * - Real USDT (Tether) token
 * - Real DAI token
 * 
 * To run these tests:
 * 1. Set MAINNET_RPC_URL in .env file
 * 2. For fork testing: Set FORK_MAINNET=true in .env
 * 3. For live mainnet: Connect to mainnet network
 */

describe("IOTraderPrediction - Mainnet Integration", function () {
  // REAL MAINNET ADDRESSES
  const MAINNET_ADDRESSES = {
    // Chainlink Price Feed Oracles
    ORACLES: {
      ETH_USD: "0x5f4eC3Df9cbd43714FE2740f5E3616155c5b8419",
      BTC_USD: "0xF4030086522a5bEEa4988F8cA5B36dbC97BeE88c",
      LINK_USD: "0x2c1d072e956AFFC0D435Cb7AC38EF18d24d9127c",
      DAI_USD: "0xAed0c38402a5d19df6E4c03F4E2DceD6e29c1ee9",
      USDC_USD: "0x8fFfFfd4AfB6115b954Bd326cbe7B4BA576818f6",
      USDT_USD: "0x3E7d1eAB13ad0104d2750B8863b489D65364e32D",
    },
    // Real ERC20 Tokens
    TOKENS: {
      USDT: "0xdAC17F958D2ee523a2206206994597C13D831ec7", // Tether USD (6 decimals)
      USDC: "0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48", // USD Coin (6 decimals)
      DAI: "0x6B175474E89094C44Da98b954EedeAC495271d0F", // DAI Stablecoin (18 decimals)
      WETH: "0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2", // Wrapped Ether
    },
    // Common addresses for testing
    WHALES: {
      USDT_WHALE: "0x5d3a536E4D6DbD6114cc1Ead35777bAB948E3643", // Compound USDT holder
      USDC_WHALE: "0x55FE002aefF02F77364de339a1292923A15844B8", // USDC whale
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

    // Get real Chainlink oracles
    const ethUsdOracle = await ethers.getContractAt(
      ORACLE_ABI,
      MAINNET_ADDRESSES.ORACLES.ETH_USD
    );
    const btcUsdOracle = await ethers.getContractAt(
      ORACLE_ABI,
      MAINNET_ADDRESSES.ORACLES.BTC_USD
    );

    // Get real ERC20 tokens
    const usdt = await ethers.getContractAt(ERC20_ABI, MAINNET_ADDRESSES.TOKENS.USDT);
    const usdc = await ethers.getContractAt(ERC20_ABI, MAINNET_ADDRESSES.TOKENS.USDC);

    return {
      iotrader,
      ethUsdOracle,
      btcUsdOracle,
      usdt,
      usdc,
      owner,
      user1,
      user2,
      user3,
    };
  }

  describe("Real Chainlink Oracle Integration", function () {
    it("Should read real ETH/USD price from Chainlink", async function () {
      const { ethUsdOracle } = await loadFixture(deployFixture);

      const [, price, , updatedAt] = await ethUsdOracle.latestRoundData();

      // Verify price is valid
      expect(price).to.be.gt(0);
      expect(updatedAt).to.be.gt(0);

      // Check price is recent (within last hour)
      const currentTime = await time.latest();
      expect(currentTime - updatedAt).to.be.lt(3600);

      console.log(`\n✅ Real ETH/USD Price: $${Number(price) / 1e8}`);
      console.log(`   Last updated: ${new Date(Number(updatedAt) * 1000).toISOString()}`);
    });

    it("Should read real BTC/USD price from Chainlink", async function () {
      const { btcUsdOracle } = await loadFixture(deployFixture);

      const [, price, , updatedAt] = await btcUsdOracle.latestRoundData();

      expect(price).to.be.gt(0);
      expect(updatedAt).to.be.gt(0);

      console.log(`\n✅ Real BTC/USD Price: $${Number(price) / 1e8}`);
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

  describe("Create Market with Real Chainlink Oracle", function () {
    it("Should create market using real ETH/USD oracle", async function () {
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
      expect(market.oracle.target.toLowerCase()).to.equal(
        ethUsdOracle.target.toLowerCase()
      );
      expect(market.threshold).to.equal(threshold);

      console.log(`\n✅ Market created with real Chainlink oracle`);
      console.log(`   Current ETH Price: $${currentEthPrice.toFixed(2)}`);
      console.log(`   Market Threshold: $${(Number(threshold) / 1e8).toFixed(2)}`);
    });

    it("Should create market using real BTC/USD oracle", async function () {
      const { iotrader, btcUsdOracle } = await loadFixture(deployFixture);

      const [, currentPrice] = await btcUsdOracle.latestRoundData();
      const threshold = currentPrice + ethers.parseUnits("10000", 8);

      await iotrader.createMarket(
        "Will BTC reach $100k?",
        86400,
        btcUsdOracle.target,
        threshold,
        ethers.ZeroAddress
      );

      const market = await iotrader.markets(1);
      expect(market.oracle.target.toLowerCase()).to.equal(
        btcUsdOracle.target.toLowerCase()
      );
    });
  });

  describe("Market Settlement with Real Oracle", function () {
    it("Should settle market using real Chainlink price", async function () {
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

      console.log(`\n✅ Market settled with real Chainlink price`);
      console.log(`   Threshold: $${(Number(threshold) / 1e8).toFixed(2)}`);
      console.log(`   Final Price: $${(Number(settledPrice) / 1e8).toFixed(2)}`);
      console.log(`   Outcome: ${market.outcomeYes ? "YES" : "NO"} won`);
    });
  });

  describe("Real USDT Token Integration", function () {
    it("Should read USDT balance from mainnet", async function () {
      const { usdt, user1 } = await loadFixture(deployFixture);

      // Try to get balance (will be 0 if user has no USDT, but should not revert)
      const balance = await usdt.balanceOf(user1.address);
      expect(balance).to.be.gte(0);

      const decimals = await usdt.decimals();
      expect(decimals).to.equal(6);

      const symbol = await usdt.symbol();
      expect(symbol).to.equal("USDT");

      console.log(`\n✅ USDT Token Info:`);
      console.log(`   Symbol: ${symbol}`);
      console.log(`   Decimals: ${decimals}`);
      console.log(`   User Balance: ${Number(balance) / 1e6} USDT`);
    });

    it("Should add USDT as supported token", async function () {
      const { iotrader, usdt, owner } = await loadFixture(deployFixture);

      await iotrader.connect(owner).addSupportedToken(usdt.target);

      expect(await iotrader.supportedTokens(usdt.target)).to.equal(true);
      console.log(`\n✅ USDT added as supported token`);
    });

    it("Should create market with USDT payment token", async function () {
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

  describe("Real USDT Betting (if user has USDT)", function () {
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
      console.log(`\n   User USDT Balance: ${Number(userBalance) / 1e6} USDT`);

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

        console.log(`\n✅ Successfully bet ${Number(betAmount) / 1e6} USDT`);
      } else {
        console.log(`\n⚠️  User has no USDT - skipping betting test`);
        console.log(`   To test USDT betting, fund user1 address with USDT`);
      }
    });
  });

  describe("Price Prediction with Real Oracle", function () {
    it("Should open long prediction using real Chainlink price", async function () {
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
      expect(prediction.oracle.target.toLowerCase()).to.equal(
        ethUsdOracle.target.toLowerCase()
      );

      console.log(`\n✅ Long prediction opened`);
      console.log(`   Target Price: $${(Number(targetPrice) / 1e8).toFixed(2)}`);
    });

    it("Should settle prediction using real Chainlink price", async function () {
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

      console.log(`\n✅ Prediction settled with real Chainlink price`);
      console.log(`   Won: ${prediction.won}`);
    });
  });

  describe("Oracle Data Validation", function () {
    it("Should validate real Chainlink oracle data freshness", async function () {
      const { ethUsdOracle } = await loadFixture(deployFixture);

      const [, price, , updatedAt] = await ethUsdOracle.latestRoundData();
      const currentTime = await time.latest();

      // Check data is fresh
      const age = currentTime - updatedAt;
      expect(age).to.be.lt(3600); // Less than 1 hour old

      console.log(`\n✅ Oracle data validation:`);
      console.log(`   Price: $${Number(price) / 1e8}`);
      console.log(`   Data age: ${age} seconds`);
      expect(price).to.be.gt(0);
      expect(updatedAt).to.be.gt(0);
    });
  });

  describe("Multiple Oracle Feeds", function () {
    it("Should work with different Chainlink price feeds", async function () {
      const { iotrader, owner } = await loadFixture(deployFixture);

      const oracles = [
        MAINNET_ADDRESSES.ORACLES.ETH_USD,
        MAINNET_ADDRESSES.ORACLES.BTC_USD,
        MAINNET_ADDRESSES.ORACLES.LINK_USD,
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

        console.log(`\n✅ Created market with ${description}`);
        console.log(`   Price: $${Number(price) / 1e8}`);
      }

      expect(await iotrader.marketCount()).to.equal(oracles.length);
    });
  });
});

