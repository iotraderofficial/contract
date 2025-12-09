# Chainlink Oracle Guide

## How Chainlink Works in IOTraderPrediction

### Overview

Chainlink Price Feeds provide decentralized, tamper-proof price data on-chain. Your contract uses these feeds to settle markets and predictions based on real-world asset prices.

---

## Architecture

```
┌─────────────────┐
│  Real Exchanges │ (Coinbase, Binance, Kraken, etc.)
└────────┬────────┘
         │ Price Data
         ▼
┌─────────────────┐
│ Chainlink Nodes │ (Multiple independent nodes)
│  (Aggregation)  │
└────────┬────────┘
         │ Aggregated Price
         ▼
┌─────────────────┐
│ On-Chain Oracle │ (AggregatorV3Interface contract)
│     Contract    │
└────────┬────────┘
         │ latestRoundData()
         ▼
┌─────────────────┐
│ Your Contract   │ (IOTraderPrediction)
└─────────────────┘
```

---

## How It Works Step-by-Step

### 1. **Price Aggregation (Off-Chain)**
- Multiple Chainlink nodes fetch prices from major exchanges
- They aggregate prices using median/average to reduce manipulation
- Nodes submit prices to Chainlink aggregator contract

### 2. **On-Chain Storage**
- Aggregated price is stored in the Chainlink oracle contract
- Updated regularly (every heartbeat or when price deviates significantly)
- Historical prices stored as "rounds"

### 3. **Your Contract Reads Price**
- Your contract calls `latestRoundData()` on the oracle contract
- Gets the latest aggregated price
- Uses it to settle markets/predictions

---

## Chainlink Price Feed Addresses

### Ethereum Mainnet Examples

| Asset Pair | Oracle Address | Decimals |
|------------|----------------|----------|
| ETH/USD | `0x5f4eC3Df9cbd43714FE2740f5E3616155c5b8419` | 8 |
| BTC/USD | `0xF4030086522a5bEEa4988F8cA5B36dbC97BeE88c` | 8 |
| LINK/USD | `0x2c1d072e956AFFC0D435Cb7AC38EF18d24d9127c` | 8 |
| USDT/USD | `0x3E7d1eAB13ad0104d2750B8863b489D65364e32D` | 8 |

**Find more:** [Chainlink Data Feeds](https://docs.chain.link/data-feeds/price-feeds/addresses)

---

## Understanding Price Decimals

Chainlink Price Feeds typically use **8 decimals**.

### Example:
- If ETH price is **$3,000.50**
- Chainlink stores it as: **300050000000** (3000.50 * 10^8)
- To convert back: `price / 10^8 = 3000.50`

### In Your Contract:

When creating a market:
```solidity
// Market: "Will ETH reach $5000?"
createMarket(
    "Will ETH reach $5000?",
    86400,
    0x5f4eC3Df9cbd43714FE2740f5E3616155c5b8419,  // ETH/USD oracle
    5000 * 1e8,  // $5000 in 8 decimals = 500000000000
    address(0)
);
```

When settling:
```solidity
// Chainlink returns: 500050000000 (means $5000.50)
int256 price = 500050000000;
int256 threshold = 500000000000;  // $5000.00

bool yesWon = price >= threshold;  // true (YES wins!)
```

---

## Data Validation (Critical!)

Your contract validates oracle data for security:

```solidity
(
    ,
    int256 price,
    ,
    uint256 updatedAt,
    
) = m.oracle.latestRoundData();

// 1. Check price is valid
require(price > 0, "Invalid price");

// 2. Check round is complete
require(updatedAt > 0, "Round not complete");

// 3. Check price is fresh (not stale)
require(block.timestamp - updatedAt <= 3600, "Price data too stale");
```

### Why These Checks Matter:

1. **`price > 0`**: Prevents using invalid/zero prices
2. **`updatedAt > 0`**: Ensures round data is complete
3. **Staleness Check**: Ensures price is recent (max 1 hour old)
   - If oracle stops updating, stale data could be exploited
   - 1 hour threshold prevents using outdated prices

---

## Complete Example: Creating and Settling a Market

### Step 1: Create Market

```javascript
// Using ethers.js
const ethUsdOracle = "0x5f4eC3Df9cbd43714FE2740f5E3616155c5b8419";
const targetPrice = ethers.parseUnits("5000", 8); // $5000 with 8 decimals

await iotrader.createMarket(
    "Will ETH reach $5000 by end of week?",
    7 * 24 * 60 * 60,  // 7 days
    ethUsdOracle,
    targetPrice,
    ethers.ZeroAddress  // Native token
);
```

### Step 2: Users Place Bets

```javascript
// Bet YES with 1 ETH
await iotrader.betOnMarket(1, true, { value: ethers.parseEther("1") });

// Bet NO with 0.5 ETH
await iotrader.betOnMarket(1, false, { value: ethers.parseEther("0.5") });
```

### Step 3: Close Market (After End Time)

```javascript
// Anyone can call this after endTime
await iotrader.closeMarket(1);
```

### Step 4: Settle Market (Uses Chainlink)

```javascript
// Anyone can call this - it fetches price from Chainlink
await iotrader.settleMarket(1);

// What happens inside:
// 1. Calls oracle.latestRoundData()
// 2. Gets current ETH/USD price (e.g., $5100)
// 3. Compares: $5100 >= $5000? YES → YES wins
// 4. Market state → Settled
```

### Step 5: Claim Winnings

```javascript
// Winners claim their share
await iotrader.claimMarketFunds(1);
```

---

## Testing with Mock Oracles

For local testing, you can deploy a mock oracle:

```solidity
// MockAggregatorV3.sol
import "@chainlink/contracts/src/v0.8/shared/interfaces/AggregatorV3Interface.sol";

contract MockAggregatorV3 is AggregatorV3Interface {
    int256 public price;
    uint256 public timestamp;

    function setPrice(int256 _price) external {
        price = _price;
        timestamp = block.timestamp;
    }

    function latestRoundData()
        external
        view
        returns (
            uint80 roundId,
            int256 answer,
            uint256 startedAt,
            uint256 updatedAt,
            uint80 answeredInRound
        )
    {
        return (1, price, timestamp, timestamp, 1);
    }

    function decimals() external pure returns (uint8) {
        return 8;
    }

    function description() external pure returns (string memory) {
        return "Mock ETH/USD";
    }

    function version() external pure returns (uint256) {
        return 1;
    }

    function getRoundData(uint80) external pure returns (uint80, int256, uint256, uint256, uint80) {
        revert("Not implemented");
    }
}
```

---

## Common Chainlink Networks

### Mainnets:
- **Ethereum**: [docs.chain.link/data-feeds/price-feeds/addresses](https://docs.chain.link/data-feeds/price-feeds/addresses?network=ethereum)
- **Polygon**: [docs.chain.link/data-feeds/price-feeds/addresses?network=polygon](https://docs.chain.link/data-feeds/price-feeds/addresses?network=polygon)
- **BSC**: [docs.chain.link/data-feeds/price-feeds/addresses?network=bnb-chain](https://docs.chain.link/data-feeds/price-feeds/addresses?network=bnb-chain)
- **Avalanche**: [docs.chain.link/data-feeds/price-feeds/addresses?network=avalanche](https://docs.chain.link/data-feeds/price-feeds/addresses?network=avalanche)

### Testnets:
- **Sepolia**: [docs.chain.link/data-feeds/price-feeds/addresses?network=ethereum-sepolia](https://docs.chain.link/data-feeds/price-feeds/addresses?network=ethereum-sepolia)
- **Mumbai**: [docs.chain.link/data-feeds/price-feeds/addresses?network=polygon-mumbai](https://docs.chain.link/data-feeds/price-feeds/addresses?network=polygon-mumbai)

---

## Security Considerations

### ✅ What Your Contract Does Right:

1. **Permissionless Settlement**: Anyone can settle (prevents owner manipulation)
2. **Staleness Check**: Rejects data older than 1 hour
3. **Price Validation**: Ensures price > 0 and round is complete
4. **Decentralized Oracle**: Uses Chainlink (not a single data source)

### ⚠️ Potential Risks:

1. **Oracle Failure**: If Chainlink stops updating, markets can't settle
   - **Mitigation**: Staleness check prevents using old data
   
2. **Flash Loan Attacks**: Large price movements during settlement
   - **Mitigation**: Your contract uses latest aggregated price (harder to manipulate)

3. **Round ID Validation**: Your contract doesn't check `roundId` consistency
   - **Enhancement**: Could add `answeredInRound == roundId` check

---

## Advanced: Adding Round ID Validation

For extra security, you could enhance validation:

```solidity
function settleMarket(uint256 _id) external {
    Market storage m = markets[_id];
    require(m.state == MarketState.Closed, "Market not closed");

    (
        uint80 roundId,
        int256 price,
        ,
        uint256 updatedAt,
        uint80 answeredInRound
    ) = m.oracle.latestRoundData();

    // Enhanced validation
    require(price > 0, "Invalid price");
    require(updatedAt > 0, "Round not complete");
    require(roundId == answeredInRound, "Stale round");  // NEW
    require(block.timestamp - updatedAt <= 3600, "Price data too stale");

    bool yesWon = price >= m.threshold;
    m.outcomeYes = yesWon;
    m.state = MarketState.Settled;

    emit MarketSettled(_id, yesWon, price);
}
```

---

## Quick Reference

### Getting Price in JavaScript:

```javascript
const oracle = await ethers.getContractAt(
    "AggregatorV3Interface",
    "0x5f4eC3Df9cbd43714FE2740f5E3616155c5b8419"  // ETH/USD
);

const [, price, , updatedAt] = await oracle.latestRoundData();

// Convert to readable price
const ethPrice = Number(price) / 1e8;  // $3000.50
console.log(`ETH Price: $${ethPrice}`);
```

### Converting Prices:

```javascript
// From dollar amount to Chainlink format
function toChainlinkPrice(usdAmount) {
    return ethers.parseUnits(usdAmount.toString(), 8);
}

// From Chainlink format to dollar amount
function fromChainlinkPrice(chainlinkPrice) {
    return Number(chainlinkPrice) / 1e8;
}

// Examples
const $5000 = toChainlinkPrice(5000);  // 500000000000
const readable = fromChainlinkPrice("500000000000");  // 5000
```

---

## Summary

**Chainlink provides:**
- ✅ Decentralized price data
- ✅ Aggregated from multiple sources
- ✅ Regular updates
- ✅ On-chain availability
- ✅ Tamper-resistant

**Your contract uses Chainlink to:**
- Settle YES/NO markets based on price thresholds
- Settle Long/Short predictions based on target prices
- Ensure fair, manipulation-resistant outcomes

**Key Takeaway:** Chainlink acts as a trustless bridge between real-world prices and your on-chain prediction markets!

