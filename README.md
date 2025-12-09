# IOTraderPrediction Contract

A decentralized prediction market platform supporting YES/NO markets and Long/Short price predictions with Chainlink oracle integration and multi-token support (native tokens + ERC20).

## Table of Contents

- [YES/NO Markets](#yesno-markets)
- [Price Predictions (Long/Short)](#price-predictions-longshort)
- [Admin Functions](#admin-functions)
- [View Functions](#view-functions)
- [Events](#events)

---

## YES/NO Markets

### `createMarket`

Creates a new YES/NO prediction market.

**Parameters:**
- `_question` (string): The question for the market (e.g., "Will BTC reach $100k by end of year?")
- `_duration` (uint256): Duration in seconds until market closes
- `_oracle` (address): Chainlink AggregatorV3Interface oracle address
- `_threshold` (int256): Price threshold - YES wins if price >= threshold, NO wins if price < threshold
- `_paymentToken` (address): Token address for betting (address(0) for native token, or ERC20 token address)

**Requirements:**
- `_duration` must be > 0
- `_oracle` cannot be zero address
- `_paymentToken` must be native token (address(0)) or a supported ERC20 token

**Example:**
```solidity
createMarket(
    "Will ETH reach $5000?",
    86400,  // 1 day
    0x5f4eC3Df9cbd43714FE2740f5E3616155c5b8419,  // ETH/USD oracle
    5000 * 1e8,  // $5000 (Chainlink price feeds use 8 decimals)
    address(0)  // Native token
);
```

---

### `betOnMarket`

Place a bet on a market using native token (ETH/BNB/etc).

**Parameters:**
- `_id` (uint256): Market ID
- `_yes` (bool): true for YES, false for NO

**Requirements:**
- Market must be in Open state
- Current time must be before market endTime
- Must send native token value with transaction
- Market must use native token as payment

**Example:**
```solidity
// Bet 0.1 ETH on YES
betOnMarket(1, true);  // with 0.1 ETH sent
```

---

### `betOnMarketWithToken`

Place a bet on a market using ERC20 token.

**Parameters:**
- `_id` (uint256): Market ID
- `_yes` (bool): true for YES, false for NO
- `_amount` (uint256): Amount of tokens to bet

**Requirements:**
- Market must be in Open state
- Current time must be before market endTime
- Market must use ERC20 token (not native)
- Token must be supported
- User must have approved the contract to spend tokens

**Example:**
```solidity
// First approve tokens
IERC20(usdtAddress).approve(contractAddress, 1000 * 1e6);
// Then bet
betOnMarketWithToken(1, true, 1000 * 1e6);  // Bet 1000 USDT on YES
```

---

### `closeMarket`

**Permissionless** - Anyone can close a market after it expires.

**Parameters:**
- `_id` (uint256): Market ID

**Requirements:**
- Market must be in Open state
- Current time must be >= market endTime

**State Transition:** Open → Closed

---

### `settleMarket`

**Permissionless** - Anyone can settle a market using Chainlink oracle data.

**Parameters:**
- `_id` (uint256): Market ID

**Requirements:**
- Market must be in Closed state
- Oracle must return valid price data
- Price data must be less than 1 hour old

**Logic:**
- Fetches latest price from Chainlink oracle
- YES wins if `price >= threshold`
- NO wins if `price < threshold`

**State Transition:** Closed → Settled

---

### `claimMarketFunds`

Claim winnings from a settled market.

**Parameters:**
- `_id` (uint256): Market ID

**Requirements:**
- Market must be in Settled state
- User must have winning bets (not already claimed)
- User must have bet on the winning side (YES or NO)

**Payout Calculation:**
```
payout = (totalPool * userStake) / winnersPool
```

---

## Price Predictions (Long/Short)

### `openLongPrediction`

Open a LONG position (betting price will be >= target price).

**Parameters:**
- `_targetPrice` (uint256): Target price to bet against
- `_duration` (uint256): Duration in seconds until expiry
- `_leverage` (uint256): Leverage multiplier (1 = 1x, 2 = 2x, etc.)
- `_oracle` (address): Chainlink AggregatorV3Interface oracle address
- `_paymentToken` (address): Token address (address(0) for native)

**Requirements:**
- Must send native token value with transaction (if using native token)
- `_oracle` cannot be zero address
- `_duration` must be > 0
- `_leverage` must be > 0

**Example:**
```solidity
openLongPrediction(
    5000 * 1e8,  // Target: $5000
    3600,        // 1 hour
    2,           // 2x leverage
    ethUsdOracle,
    address(0)   // Native token
);  // with 0.1 ETH sent
```

---

### `openLongPredictionWithToken`

Open a LONG position using ERC20 token.

**Parameters:**
- `_targetPrice` (uint256): Target price
- `_duration` (uint256): Duration in seconds
- `_leverage` (uint256): Leverage multiplier
- `_oracle` (address): Oracle address
- `_paymentToken` (address): ERC20 token address
- `_amount` (uint256): Amount of tokens to stake

**Requirements:**
- Token must be supported
- User must have approved the contract to spend tokens
- `_paymentToken` cannot be native token address

---

### `openShortPrediction`

Open a SHORT position (betting price will be <= target price).

**Parameters:**
- `_targetPrice` (uint256): Target price
- `_duration` (uint256): Duration in seconds
- `_leverage` (uint256): Leverage multiplier
- `_oracle` (address): Oracle address
- `_paymentToken` (address): Token address (address(0) for native)

**Same as `openLongPrediction` but for SHORT positions.**

---

### `openShortPredictionWithToken`

Open a SHORT position using ERC20 token.

**Parameters:**
- `_targetPrice` (uint256): Target price
- `_duration` (uint256): Duration in seconds
- `_leverage` (uint256): Leverage multiplier
- `_oracle` (address): Oracle address
- `_paymentToken` (address): ERC20 token address
- `_amount` (uint256): Amount of tokens to stake

---

### `closePrediction`

**Permissionless** - Anyone can close a prediction after expiry.

**Parameters:**
- `_id` (uint256): Prediction ID

**Requirements:**
- Prediction must be in Active state
- Current time must be >= prediction expiry

**State Transition:** Active → Closed

---

### `settlePrediction`

**Permissionless** - Anyone can settle a prediction using Chainlink oracle.

**Parameters:**
- `_id` (uint256): Prediction ID

**Requirements:**
- Prediction must be in Closed state
- Oracle must return valid price data
- Price data must be less than 1 hour old

**Payout Calculation (if won):**
```
payout = stake * leverage * 2
```
Capped by contract balance.

**State Transition:** Closed → Settled

---

### `claimPredictionPayout`

Claim payout from a settled prediction.

**Parameters:**
- `_id` (uint256): Prediction ID

**Requirements:**
- Prediction must be in Settled state
- Must be the prediction creator
- Payout must be > 0

---

## Admin Functions

### `setFeeBps`

Set the protocol fee in basis points (10000 = 100%).

**Parameters:**
- `_feeBps` (uint256): Fee in basis points (max 1000 = 10%)

**Access:** Owner only

**Example:**
```solidity
setFeeBps(100);  // 1% fee
```

---

### `addSupportedToken`

Add an ERC20 token as a supported payment method.

**Parameters:**
- `_token` (address): ERC20 token contract address

**Access:** Owner only

**Example:**
```solidity
addSupportedToken(0xdAC17F958D2ee523a2206206994597C13D831ec7);  // USDT
```

---

### `removeSupportedToken`

Remove an ERC20 token from supported payment methods.

**Parameters:**
- `_token` (address): ERC20 token contract address

**Access:** Owner only

---

### `withdrawFees`

Withdraw collected protocol fees (native token).

**Parameters:**
- `_to` (address payable): Recipient address
- `_amount` (uint256): Amount to withdraw

**Access:** Owner only

**Requirements:**
- `_to` cannot be zero address
- `_amount` cannot exceed contract balance

---

### `withdrawTokenFees`

Withdraw collected protocol fees (ERC20 token).

**Parameters:**
- `_token` (address): ERC20 token address
- `_to` (address): Recipient address
- `_amount` (uint256): Amount to withdraw

**Access:** Owner only

**Requirements:**
- `_to` cannot be zero address

---

## View Functions

### `markets(uint256 id)`

Get market details.

**Returns:** Market struct containing:
- `id` (uint256)
- `question` (string)
- `endTime` (uint256)
- `yesPool` (uint256)
- `noPool` (uint256)
- `outcomeYes` (bool)
- `state` (MarketState: Open, Closed, Settled)
- `oracle` (AggregatorV3Interface)
- `threshold` (int256)
- `creator` (address)
- `paymentToken` (address)

---

### `predictions(uint256 id)`

Get prediction details.

**Returns:** PricePrediction struct containing:
- `id` (uint256)
- `user` (address)
- `targetPrice` (uint256)
- `stake` (uint256)
- `leverage` (uint256)
- `expiry` (uint256)
- `isAbove` (bool)
- `won` (bool)
- `payout` (uint256)
- `state` (PredictionState: Active, Closed, Settled)
- `oracle` (AggregatorV3Interface)
- `paymentToken` (address)

---

### `userMarketBets(uint256 marketId, address user)`

Get user's bet information for a specific market.

**Returns:** UserMarketBet struct:
- `yesAmount` (uint256)
- `noAmount` (uint256)
- `claimed` (bool)

---

### `marketCount`

Total number of markets created.

**Returns:** uint256

---

### `predictionCount`

Total number of predictions created.

**Returns:** uint256

---

### `feeBps`

Current protocol fee in basis points.

**Returns:** uint256

---

### `supportedTokens(address token)`

Check if a token is supported for payments.

**Returns:** bool

---

### `owner`

Contract owner address.

**Returns:** address

---

### `NATIVE_TOKEN`

Constant: address(0) - represents native token (ETH/BNB/etc.)

---

## Events

### Market Events

- `MarketCreated(uint256 indexed id, string question, uint256 endTime, address indexed creator, address paymentToken)`
- `MarketBetPlaced(uint256 indexed id, address indexed user, bool isYes, uint256 amount, address paymentToken)`
- `MarketClosed(uint256 indexed id)`
- `MarketSettled(uint256 indexed id, bool yesWon, int256 finalPrice)`
- `MarketFundsClaimed(uint256 indexed id, address indexed user, uint256 payout, address paymentToken)`

### Prediction Events

- `PredictionOpened(uint256 indexed id, address indexed user, bool isLong, address paymentToken)`
- `PredictionClosed(uint256 indexed id)`
- `PredictionSettled(uint256 indexed id, bool won, uint256 payout, int256 finalPrice)`
- `PredictionPayoutClaimed(uint256 indexed id, address indexed user, uint256 amount, address paymentToken)`

---

## Important Notes

1. **Permissionless Settlement**: Both `closeMarket()`, `settleMarket()`, `closePrediction()`, and `settlePrediction()` are permissionless - anyone can call them when conditions are met. This prevents manipulation by removing owner control.

2. **Chainlink Oracle**: All settlement uses Chainlink Price Feeds (AggregatorV3Interface). Oracle data must be less than 1 hour old.

3. **Fee Structure**: Protocol fee (default 1%) is deducted from all bets/predictions. Fees accumulate in the contract and can be withdrawn by owner.

4. **Token Support**: To use ERC20 tokens:
   - Owner must add token via `addSupportedToken()`
   - Users must approve contract to spend tokens
   - Use the `WithToken` versions of functions

5. **Price Decimals**: Chainlink price feeds typically use 8 decimals. Adjust threshold values accordingly (e.g., $5000 = 5000 * 1e8).

6. **Leverage Risk**: Higher leverage = higher potential payout but also higher risk if prediction is wrong.

---

## Deployment

```bash
npm run deploy
```

This will deploy the IOTraderPrediction contract. After deployment, add supported tokens:

```solidity
iotrader.addSupportedToken("USDT_ADDRESS");
```

