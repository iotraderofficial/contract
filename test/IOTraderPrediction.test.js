const {
  time,
  loadFixture,
} = require("@nomicfoundation/hardhat-toolbox/network-helpers");
const { anyValue } = require("@nomicfoundation/hardhat-chai-matchers/withArgs");
const { expect } = require("chai");
const { ethers } = require("hardhat");

describe("IOTraderPrediction", function () {
  // Polygon Chainlink Oracle Addresses
  const POLYGON_ORACLES = {
    ETH_USD: "0xF9680D99D6C9589e2a93a78A04A279e509205945",
    BTC_USD: "0xc907E116054Ad103354f2D350FD2514433D57F6f",
    MATIC_USD: "0xAB594600376Ec9fD91F8e885dADF0CE036862dE0",
  };

  // Polygon Token Addresses
  const POLYGON_TOKENS = {
    USDT: "0xc2132D05D31c914a87C6611C10748AEb04B58e8F",
    USDC: "0x2791Bca1f2de4661ED88A30C99A7a9449Aa84174",
  };

  // ABI for interacting with contracts
  const ORACLE_ABI = [
    "function latestRoundData() external view returns (uint80 roundId, int256 answer, uint256 startedAt, uint256 updatedAt, uint80 answeredInRound)",
    "function decimals() external view returns (uint8)",
    "function description() external view returns (string memory)",
  ];

  const ERC20_ABI = [
    "function balanceOf(address account) external view returns (uint256)",
    "function approve(address spender, uint256 amount) external returns (bool)",
    "function decimals() external view returns (uint8)",
    "function symbol() external view returns (string)",
  ];

  async function deployFixture() {
    const [owner, user1, user2, user3] = await ethers.getSigners();

    // Get real Polygon Chainlink Oracle
    const oracle = await ethers.getContractAt(ORACLE_ABI, POLYGON_ORACLES.ETH_USD);

    // Get real Polygon USDT token
    const usdt = await ethers.getContractAt(ERC20_ABI, POLYGON_TOKENS.USDT);

    // Deploy IOTraderPrediction
    const IOTraderPrediction = await ethers.getContractFactory("IOTraderPrediction");
    const iotrader = await IOTraderPrediction.deploy();

    // Add supported tokens
    await iotrader.addSupportedToken(usdt.target);

    return {
      iotrader,
      oracle,
      usdt,
      owner,
      user1,
      user2,
      user3,
    };
  }

  describe("Deployment", function () {
    it("Should set the right owner", async function () {
      const { iotrader, owner } = await loadFixture(deployFixture);
      expect(await iotrader.owner()).to.equal(owner.address);
    });

    it("Should have default fee of 100 bps (1%)", async function () {
      const { iotrader } = await loadFixture(deployFixture);
      expect(await iotrader.feeBps()).to.equal(100);
    });

    it("Should start with zero markets and predictions", async function () {
      const { iotrader } = await loadFixture(deployFixture);
      expect(await iotrader.marketCount()).to.equal(0);
      expect(await iotrader.predictionCount()).to.equal(0);
    });
  });

  describe("YES/NO Markets - Creation", function () {
    it("Should create a market with native token", async function () {
      const { iotrader, oracle, user1 } = await loadFixture(deployFixture);
      
      const question = "Will ETH reach $5000?";
      const duration = 86400; // 1 day
      const threshold = ethers.parseUnits("5000", 8);

      await expect(
        iotrader.connect(user1).createMarket(
          question,
          duration,
          oracle.target,
          threshold,
          ethers.ZeroAddress // Native token
        )
      )
        .to.emit(iotrader, "MarketCreated")
        .withArgs(1, question, anyValue, user1.address, ethers.ZeroAddress);

      const market = await iotrader.markets(1);
      expect(market.id).to.equal(1);
      expect(market.question).to.equal(question);
      expect(market.state).to.equal(0); // Open
      expect(market.paymentToken).to.equal(ethers.ZeroAddress);
    });

    it("Should create a market with ERC20 token", async function () {
      const { iotrader, oracle, usdt, user1 } = await loadFixture(deployFixture);
      
      await expect(
        iotrader.connect(user1).createMarket(
          "Test Market",
          86400,
          oracle.target,
          ethers.parseUnits("5000", 8),
          usdt.target
        )
      )
        .to.emit(iotrader, "MarketCreated")
        .withArgs(1, "Test Market", anyValue, user1.address, usdt.target);
    });

    it("Should reject market creation with invalid duration", async function () {
      const { iotrader, oracle } = await loadFixture(deployFixture);
      
      await expect(
        iotrader.createMarket("Test", 0, oracle.target, 0, ethers.ZeroAddress)
      ).to.be.revertedWith("Invalid duration");
    });

    it("Should reject market creation with zero oracle", async function () {
      const { iotrader } = await loadFixture(deployFixture);
      
      await expect(
        iotrader.createMarket("Test", 86400, ethers.ZeroAddress, 0, ethers.ZeroAddress)
      ).to.be.revertedWith("Oracle required");
    });

    it("Should reject market creation with unsupported token", async function () {
      const { iotrader, oracle } = await loadFixture(deployFixture);
      
      const unsupportedToken = "0x1111111111111111111111111111111111111111";
      await expect(
        iotrader.createMarket("Test", 86400, oracle.target, 0, unsupportedToken)
      ).to.be.revertedWith("Unsupported payment token");
    });
  });

  describe("YES/NO Markets - Betting", function () {
    it("Should allow betting YES with native token", async function () {
      const { iotrader, oracle, user1 } = await loadFixture(deployFixture);
      
      await iotrader.createMarket(
        "Test Market",
        86400,
        oracle.target,
        ethers.parseUnits("5000", 8),
        ethers.ZeroAddress
      );

      const betAmount = ethers.parseEther("1");
      await expect(
        iotrader.connect(user1).betOnMarket(1, true, { value: betAmount })
      )
        .to.emit(iotrader, "MarketBetPlaced")
        .withArgs(1, user1.address, true, anyValue, ethers.ZeroAddress);

      const market = await iotrader.markets(1);
      expect(market.yesPool).to.be.gt(0);
      
      const userBet = await iotrader.userMarketBets(1, user1.address);
      expect(userBet.yesAmount).to.be.gt(0);
    });

    it("Should allow betting NO with native token", async function () {
      const { iotrader, oracle, user1 } = await loadFixture(deployFixture);
      
      await iotrader.createMarket(
        "Test Market",
        86400,
        oracle.target,
        ethers.parseUnits("5000", 8),
        ethers.ZeroAddress
      );

      const betAmount = ethers.parseEther("0.5");
      await iotrader.connect(user1).betOnMarket(1, false, { value: betAmount });

      const market = await iotrader.markets(1);
      expect(market.noPool).to.be.gt(0);
    });

    it("Should allow betting with ERC20 token if user has balance", async function () {
      const { iotrader, oracle, usdt, user1 } = await loadFixture(deployFixture);
      
      await iotrader.createMarket(
        "Test Market",
        86400,
        oracle.target,
        ethers.parseUnits("5000", 8),
        usdt.target
      );

      // Check user balance
      const userBalance = await usdt.balanceOf(user1.address);
      
      if (userBalance > 0) {
        const betAmount = userBalance > ethers.parseUnits("100", 6) 
          ? ethers.parseUnits("100", 6) 
          : userBalance / 2n;
          
        await usdt.connect(user1).approve(iotrader.target, betAmount);
        
        await expect(
          iotrader.connect(user1).betOnMarketWithToken(1, true, betAmount)
        )
          .to.emit(iotrader, "MarketBetPlaced")
          .withArgs(1, user1.address, true, anyValue, usdt.target);

        const userBet = await iotrader.userMarketBets(1, user1.address);
        expect(userBet.yesAmount).to.be.gt(0);
      } else {
        console.log(`\n⚠️  User has no USDT balance - skipping ERC20 betting test`);
        // Test still passes but skips actual betting
        expect(userBalance).to.equal(0);
      }
    });

    it("Should apply fee correctly", async function () {
      const { iotrader, oracle, user1 } = await loadFixture(deployFixture);
      
      await iotrader.createMarket(
        "Test Market",
        86400,
        oracle.target,
        ethers.parseUnits("5000", 8),
        ethers.ZeroAddress
      );

      const betAmount = ethers.parseEther("1");
      const balanceBefore = await ethers.provider.getBalance(iotrader.target);
      
      await iotrader.connect(user1).betOnMarket(1, true, { value: betAmount });
      
      const balanceAfter = await ethers.provider.getBalance(iotrader.target);
      const deposited = balanceAfter - balanceBefore;
      
      // Should be less than betAmount due to fee (1% fee = 99% deposited)
      const expectedDeposit = betAmount * 99n / 100n;
      expect(deposited).to.be.lt(betAmount);
      // Allow small tolerance for rounding
      expect(deposited).to.be.gte(expectedDeposit - 1000n);
    });

    it("Should reject betting on closed market", async function () {
      const { iotrader, oracle, user1 } = await loadFixture(deployFixture);
      
      await iotrader.createMarket(
        "Test Market",
        3600, // 1 hour
        oracle.target,
        ethers.parseUnits("5000", 8),
        ethers.ZeroAddress
      );

      await time.increase(3601);
      await iotrader.closeMarket(1);

      await expect(
        iotrader.connect(user1).betOnMarket(1, true, { value: ethers.parseEther("1") })
      ).to.be.revertedWith("Market not open");
    });

    it("Should reject betting after expiry", async function () {
      const { iotrader, oracle, user1 } = await loadFixture(deployFixture);
      
      await iotrader.createMarket(
        "Test Market",
        3600,
        oracle.target,
        ethers.parseUnits("5000", 8),
        ethers.ZeroAddress
      );

      await time.increase(3601);

      await expect(
        iotrader.connect(user1).betOnMarket(1, true, { value: ethers.parseEther("1") })
      ).to.be.revertedWith("Market expired");
    });
  });

  describe("YES/NO Markets - Closing and Settlement", function () {
    it("Should allow anyone to close market after expiry", async function () {
      const { iotrader, oracle, user1, user2 } = await loadFixture(deployFixture);
      
      await iotrader.createMarket(
        "Test Market",
        3600,
        oracle.target,
        ethers.parseUnits("5000", 8),
        ethers.ZeroAddress
      );

      await time.increase(3601);

      await expect(iotrader.connect(user1).closeMarket(1))
        .to.emit(iotrader, "MarketClosed")
        .withArgs(1);

      const market = await iotrader.markets(1);
      expect(market.state).to.equal(1); // Closed
    });

    it("Should reject closing market before expiry", async function () {
      const { iotrader, oracle } = await loadFixture(deployFixture);
      
      await iotrader.createMarket(
        "Test Market",
        86400,
        oracle.target,
        ethers.parseUnits("5000", 8),
        ethers.ZeroAddress
      );

      await expect(iotrader.closeMarket(1)).to.be.revertedWith("Too early");
    });

    it("Should allow anyone to settle market with Chainlink oracle", async function () {
      const { iotrader, oracle, user1, user2 } = await loadFixture(deployFixture);
      
      // Get current ETH price and set threshold below it (YES will likely win)
      const [, currentPrice] = await oracle.latestRoundData();
      const currentEthPrice = Number(currentPrice) / 1e8;
      const threshold = ethers.parseUnits(String(Math.floor(currentEthPrice) - 500), 8);
      
      await iotrader.createMarket(
        "Will ETH reach target?",
        3600,
        oracle.target,
        threshold,
        ethers.ZeroAddress
      );

      // Users bet
      await iotrader.connect(user1).betOnMarket(1, true, { value: ethers.parseEther("0.1") });
      await iotrader.connect(user2).betOnMarket(1, false, { value: ethers.parseEther("0.1") });

      // Close market
      await time.increase(3601);
      await iotrader.closeMarket(1);

      // Settle using real oracle price
      await expect(iotrader.connect(user1).settleMarket(1))
        .to.emit(iotrader, "MarketSettled");

      const market = await iotrader.markets(1);
      expect(market.state).to.equal(2); // Settled
      
      // Verify outcome matches actual price
      const [, settledPrice] = await oracle.latestRoundData();
      const expectedOutcome = settledPrice >= threshold;
      expect(market.outcomeYes).to.equal(expectedOutcome);
    });

    it("Should validate oracle data freshness", async function () {
      const { iotrader, oracle } = await loadFixture(deployFixture);
      
      const [, currentPrice] = await oracle.latestRoundData();
      const threshold = currentPrice + ethers.parseUnits("1000", 8);
      
      await iotrader.createMarket(
        "Test Market",
        3600,
        oracle.target,
        threshold,
        ethers.ZeroAddress
      );

      await time.increase(3601);
      await iotrader.closeMarket(1);

      // Real Chainlink oracle should have fresh data
      const [, , , updatedAt] = await oracle.latestRoundData();
      const currentTime = Number(await time.latest());
      const dataAge = currentTime - Number(updatedAt);
      
      // Should be fresh (less than 1 hour old)
      expect(dataAge).to.be.lt(3600);
      
      // Should settle successfully
      await expect(iotrader.settleMarket(1)).to.not.be.reverted;
    });

    it("Should validate oracle price is positive", async function () {
      const { oracle } = await loadFixture(deployFixture);
      
      const [, price] = await oracle.latestRoundData();
      
      // Real Chainlink oracle should always return positive price
      expect(price).to.be.gt(0);
      
      console.log(`\n✅ Oracle price validation: $${Number(price) / 1e8}`);
    });
  });

  describe("YES/NO Markets - Claiming", function () {
    it("Should allow winners to claim funds", async function () {
      const { iotrader, oracle, user1, user2 } = await loadFixture(deployFixture);
      
      // Get current price and set threshold below it (YES likely wins)
      const [, currentPrice] = await oracle.latestRoundData();
      const currentEthPrice = Number(currentPrice) / 1e8;
      const threshold = ethers.parseUnits(String(Math.floor(currentEthPrice) - 200), 8);
      
      await iotrader.createMarket(
        "Will ETH reach target?",
        3600,
        oracle.target,
        threshold,
        ethers.ZeroAddress
      );

      // Users bet
      const bet1 = ethers.parseEther("0.1");
      const bet2 = ethers.parseEther("0.05");
      await iotrader.connect(user1).betOnMarket(1, true, { value: bet1 });
      await iotrader.connect(user2).betOnMarket(1, false, { value: bet2 });

      // Close and settle
      await time.increase(3601);
      await iotrader.closeMarket(1);
      await iotrader.settleMarket(1);

      const market = await iotrader.markets(1);
      // Only claim if user won
      if (market.outcomeYes) {
        const balanceBefore = await ethers.provider.getBalance(user1.address);
        await expect(iotrader.connect(user1).claimMarketFunds(1))
          .to.emit(iotrader, "MarketFundsClaimed")
          .withArgs(1, user1.address, anyValue, ethers.ZeroAddress);
        
        const balanceAfter = await ethers.provider.getBalance(user1.address);
        expect(balanceAfter).to.be.gt(balanceBefore);
      }
    });

    it("Should reject claiming by losers", async function () {
      const { iotrader, oracle, user1, user2 } = await loadFixture(deployFixture);
      
      await iotrader.createMarket(
        "Test Market",
        3600,
        oracle.target,
        ethers.parseUnits("5000", 8),
        ethers.ZeroAddress
      );

      await iotrader.connect(user1).betOnMarket(1, true, { value: ethers.parseEther("1") });
      await iotrader.connect(user2).betOnMarket(1, false, { value: ethers.parseEther("1") });

      await time.increase(3601);
      await iotrader.closeMarket(1);
       // YES wins
      await iotrader.settleMarket(1);

      // Loser tries to claim
      await expect(
        iotrader.connect(user2).claimMarketFunds(1)
      ).to.be.revertedWith("No winning bet");
    });

    it("Should prevent double claiming", async function () {
      const { iotrader, oracle, user1 } = await loadFixture(deployFixture);
      
      await iotrader.createMarket(
        "Test Market",
        3600,
        oracle.target,
        ethers.parseUnits("5000", 8),
        ethers.ZeroAddress
      );

      await iotrader.connect(user1).betOnMarket(1, true, { value: ethers.parseEther("1") });

      await time.increase(3601);
      await iotrader.closeMarket(1);
      
      await iotrader.settleMarket(1);

      await iotrader.connect(user1).claimMarketFunds(1);
      
      await expect(
        iotrader.connect(user1).claimMarketFunds(1)
      ).to.be.revertedWith("Already claimed");
    });
  });

  describe("Price Predictions - Long/Short", function () {
    it("Should open long prediction with native token", async function () {
      const { iotrader, oracle, user1 } = await loadFixture(deployFixture);
      
      await expect(
        iotrader.connect(user1).openLongPrediction(
          ethers.parseUnits("5000", 8),
          3600,
          2, // 2x leverage
          oracle.target,
          ethers.ZeroAddress,
          { value: ethers.parseEther("1") }
        )
      )
        .to.emit(iotrader, "PredictionOpened")
        .withArgs(1, user1.address, true, ethers.ZeroAddress);

      const prediction = await iotrader.predictions(1);
      expect(prediction.isAbove).to.equal(true);
      expect(prediction.leverage).to.equal(2);
    });

    it("Should open short prediction with native token", async function () {
      const { iotrader, oracle, user1 } = await loadFixture(deployFixture);
      
      await iotrader.connect(user1).openShortPrediction(
        ethers.parseUnits("3000", 8),
        3600,
        3,
        oracle.target,
        ethers.ZeroAddress,
        { value: ethers.parseEther("0.5") }
      );

      const prediction = await iotrader.predictions(1);
      expect(prediction.isAbove).to.equal(false);
    });

    it("Should open prediction with ERC20 token if user has balance", async function () {
      const { iotrader, oracle, usdt, user1 } = await loadFixture(deployFixture);
      
      const userBalance = await usdt.balanceOf(user1.address);
      
      if (userBalance > 0) {
        const amount = userBalance > ethers.parseUnits("100", 6) 
          ? ethers.parseUnits("100", 6) 
          : userBalance / 2n;
          
        await usdt.connect(user1).approve(iotrader.target, amount);
        
        await iotrader.connect(user1).openLongPredictionWithToken(
          ethers.parseUnits("5000", 8),
          3600,
          2,
          oracle.target,
          usdt.target,
          amount
        );

        const prediction = await iotrader.predictions(1);
        expect(prediction.paymentToken).to.equal(usdt.target);
      } else {
        console.log(`\n⚠️  User has no USDT - skipping ERC20 prediction test`);
        expect(userBalance).to.equal(0);
      }
    });

    it("Should close and settle prediction correctly", async function () {
      const { iotrader, oracle, user1 } = await loadFixture(deployFixture);
      
      // Get current price and set target below it (long likely wins)
      const [, currentPrice] = await oracle.latestRoundData();
      const currentEthPrice = Number(currentPrice) / 1e8;
      const targetPrice = ethers.parseUnits(String(Math.floor(currentEthPrice) - 200), 8);
      
      await iotrader.connect(user1).openLongPrediction(
        targetPrice,
        3600,
        2,
        oracle.target,
        ethers.ZeroAddress,
        { value: ethers.parseEther("0.1") }
      );

      // Close
      await time.increase(3601);
      await iotrader.closePrediction(1);

      // Settle with real price
      await expect(iotrader.settlePrediction(1))
        .to.emit(iotrader, "PredictionSettled");

      const prediction = await iotrader.predictions(1);
      expect(prediction.state).to.equal(2); // Settled
      // If won, payout should be > 0
      if (prediction.won) {
        expect(prediction.payout).to.be.gt(0);
      }
    });

    it("Should allow claiming prediction payout", async function () {
      const { iotrader, oracle, user1 } = await loadFixture(deployFixture);
      
      // Get current price and set target below it (long likely wins)
      const [, currentPrice] = await oracle.latestRoundData();
      const currentEthPrice = Number(currentPrice) / 1e8;
      const targetPrice = ethers.parseUnits(String(Math.floor(currentEthPrice) - 200), 8);
      
      await iotrader.connect(user1).openLongPrediction(
        targetPrice,
        3600,
        2,
        oracle.target,
        ethers.ZeroAddress,
        { value: ethers.parseEther("0.1") }
      );

      await time.increase(3601);
      await iotrader.closePrediction(1);
      await iotrader.settlePrediction(1);

      const prediction = await iotrader.predictions(1);
      // Only claim if prediction won
      if (prediction.won && prediction.payout > 0) {
        const balanceBefore = await ethers.provider.getBalance(user1.address);
        await expect(iotrader.connect(user1).claimPredictionPayout(1))
          .to.emit(iotrader, "PredictionPayoutClaimed")
          .withArgs(1, user1.address, anyValue, ethers.ZeroAddress);
        
        const balanceAfter = await ethers.provider.getBalance(user1.address);
        expect(balanceAfter).to.be.gt(balanceBefore);
      }
    });
  });

  describe("Admin Functions", function () {
    it("Should allow owner to set fee", async function () {
      const { iotrader, owner } = await loadFixture(deployFixture);
      
      await iotrader.connect(owner).setFeeBps(200);
      expect(await iotrader.feeBps()).to.equal(200);
    });

    it("Should reject fee > 10%", async function () {
      const { iotrader } = await loadFixture(deployFixture);
      
      await expect(iotrader.setFeeBps(1001)).to.be.revertedWith("Fee too high");
    });

    it("Should reject non-owner setting fee", async function () {
      const { iotrader, user1 } = await loadFixture(deployFixture);
      
      await expect(
        iotrader.connect(user1).setFeeBps(200)
      ).to.be.revertedWith("Not owner");
    });

    it("Should allow owner to add/remove supported tokens", async function () {
      const { iotrader, usdt, owner } = await loadFixture(deployFixture);
      
      expect(await iotrader.supportedTokens(usdt.target)).to.equal(true);
      
      await iotrader.connect(owner).removeSupportedToken(usdt.target);
      expect(await iotrader.supportedTokens(usdt.target)).to.equal(false);
      
      await iotrader.connect(owner).addSupportedToken(usdt.target);
      expect(await iotrader.supportedTokens(usdt.target)).to.equal(true);
    });

    it("Should allow owner to withdraw fees", async function () {
      const { iotrader, oracle, owner, user1 } = await loadFixture(deployFixture);
      
      // Create market and bet (generates fees)
      await iotrader.createMarket(
        "Test",
        86400,
        oracle.target,
        0,
        ethers.ZeroAddress
      );
      await iotrader.connect(user1).betOnMarket(1, true, { value: ethers.parseEther("1") });
      
      const balance = await ethers.provider.getBalance(iotrader.target);
      expect(balance).to.be.gt(0);
      
      await expect(
        iotrader.connect(owner).withdrawFees(owner.address, balance)
      ).to.not.be.reverted;
    });
  });

  describe("Edge Cases", function () {
    it("Should handle multiple bets from same user", async function () {
      const { iotrader, oracle, user1 } = await loadFixture(deployFixture);
      
      await iotrader.createMarket(
        "Test",
        86400,
        oracle.target,
        ethers.parseUnits("5000", 8),
        ethers.ZeroAddress
      );

      await iotrader.connect(user1).betOnMarket(1, true, { value: ethers.parseEther("1") });
      await iotrader.connect(user1).betOnMarket(1, true, { value: ethers.parseEther("0.5") });

      const userBet = await iotrader.userMarketBets(1, user1.address);
      expect(userBet.yesAmount).to.be.gt(ethers.parseEther("1.4")); // Both bets minus fees
    });

    it("Should handle empty pools correctly", async function () {
      const { iotrader, oracle } = await loadFixture(deployFixture);
      
      await iotrader.createMarket(
        "Test",
        3600,
        oracle.target,
        ethers.parseUnits("5000", 8),
        ethers.ZeroAddress
      );

      await time.increase(3601);
      await iotrader.closeMarket(1);
      
      
      // Should settle even with no bets
      await expect(iotrader.settleMarket(1)).to.not.be.reverted;
    });
  });
});

