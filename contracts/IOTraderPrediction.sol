// SPDX-License-Identifier: MIT

pragma solidity ^0.8.20;


import "@chainlink/contracts/src/v0.8/shared/interfaces/AggregatorV3Interface.sol";
import "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";

contract IOTraderPrediction {
    using SafeERC20 for IERC20;

    address public owner;
    uint256 public feeBps = 100; // 1% protocol fee (basis points)

    // Supported payment tokens
    mapping(address => bool) public supportedTokens;
    address public constant NATIVE_TOKEN = address(0); // ETH/BNB/etc.
    
    constructor() {
        owner = msg.sender;
    }

    modifier onlyOwner() {
        require(msg.sender == owner, "Not owner");
        _;
    }

    // ============================================================
    // ===================== YES / NO MARKETS ======================
    // ============================================================
    enum MarketState { Open, Closed, Settled }

    struct Market {
        uint256 id;
        string question;
        uint256 endTime;
        uint256 yesPool;
        uint256 noPool;
        bool outcomeYes;                 // true = YES won, false = NO won
        MarketState state;
        AggregatorV3Interface oracle;    // Chainlink oracle used to settle market
        int256 threshold;                // price threshold for YES/NO
        address creator;                 // who created this market
        address paymentToken;            // token address (0 for native)
    }

    struct UserMarketBet {
        uint256 yesAmount;
        uint256 noAmount;
        bool claimed;
    }

    uint256 public marketCount;
    mapping(uint256 => Market) public markets;
    mapping(uint256 => mapping(address => UserMarketBet)) public userMarketBets;

    event MarketCreated(uint256 indexed id, string question, uint256 endTime, address indexed creator, address paymentToken);
    event MarketBetPlaced(uint256 indexed id, address indexed user, bool isYes, uint256 amount, address paymentToken);
    event MarketClosed(uint256 indexed id);
    event MarketSettled(uint256 indexed id, bool yesWon, int256 finalPrice);
    event MarketFundsClaimed(uint256 indexed id, address indexed user, uint256 payout, address paymentToken);

    /// @notice Anyone can create a market
    function createMarket(
        string calldata _question,
        uint256 _duration,
        address _oracle,
        int256 _threshold,
        address _paymentToken
    ) external {
        require(_duration > 0, "Invalid duration");
        require(_oracle != address(0), "Oracle required");
        require(
            _paymentToken == NATIVE_TOKEN || supportedTokens[_paymentToken],
            "Unsupported payment token"
        );

        marketCount++;
        uint256 id = marketCount;

        markets[id] = Market({
            id: id,
            question: _question,
            endTime: block.timestamp + _duration,
            yesPool: 0,
            noPool: 0,
            outcomeYes: false,
            state: MarketState.Open,
            oracle: AggregatorV3Interface(_oracle),
            threshold: _threshold,
            creator: msg.sender,
            paymentToken: _paymentToken
        });

        emit MarketCreated(id, _question, markets[id].endTime, msg.sender, _paymentToken);
    }

    function betOnMarket(uint256 _id, bool _yes) external payable {
        Market storage m = markets[_id];
        require(m.state == MarketState.Open, "Market not open");
        require(block.timestamp < m.endTime, "Market expired");

        uint256 amount;
        address paymentToken = m.paymentToken;

        if (paymentToken == NATIVE_TOKEN) {
            require(msg.value > 0, "No value sent");
            amount = msg.value;
        } else {
            require(msg.value == 0, "Use token transfer for token bets");
            // For ERC20, user should approve first, then we transfer
            amount = 0; // Will be handled in betOnMarketWithToken
            revert("Use betOnMarketWithToken for ERC20");
        }

        _placeBet(_id, _yes, amount, paymentToken);
    }

    function betOnMarketWithToken(uint256 _id, bool _yes, uint256 _amount) external {
        Market storage m = markets[_id];
        require(m.state == MarketState.Open, "Market not open");
        require(block.timestamp < m.endTime, "Market expired");
        require(m.paymentToken != NATIVE_TOKEN, "Use betOnMarket for native token");
        require(supportedTokens[m.paymentToken], "Token not supported");

        IERC20 token = IERC20(m.paymentToken);
        token.safeTransferFrom(msg.sender, address(this), _amount);

        _placeBet(_id, _yes, _amount, m.paymentToken);
    }

    function _placeBet(uint256 _id, bool _yes, uint256 _amount, address _paymentToken) internal {
        (uint256 stake, ) = _applyFee(_amount);
        Market storage m = markets[_id];
        UserMarketBet storage u = userMarketBets[_id][msg.sender];

        if (_yes) {
            m.yesPool += stake;
            u.yesAmount += stake;
        } else {
            m.noPool += stake;
            u.noAmount += stake;
        }

        emit MarketBetPlaced(_id, msg.sender, _yes, stake, _paymentToken);
    }

    /// @notice Permissionless - anyone can close market after endTime
    function closeMarket(uint256 _id) external {
        Market storage m = markets[_id];
        require(m.state == MarketState.Open, "Not open");
        require(block.timestamp >= m.endTime, "Too early");

        m.state = MarketState.Closed;
        emit MarketClosed(_id);
    }

    /// @notice Permissionless - anyone can settle using Chainlink oracle
    function settleMarket(uint256 _id) external {
        Market storage m = markets[_id];
        require(m.state == MarketState.Closed, "Market not closed");

        (
            ,
            int256 price,
            ,
            uint256 updatedAt,
            
        ) = m.oracle.latestRoundData();

        // Validate Chainlink oracle data
        require(price > 0, "Invalid price");
        require(updatedAt > 0, "Round not complete");
        // Allow up to 2 hours for fork testing (real mainnet should be < 1 hour)
        require(block.timestamp >= updatedAt && block.timestamp - updatedAt <= 7200, "Price data too stale");

        bool yesWon = price >= m.threshold;
        m.outcomeYes = yesWon;
        m.state = MarketState.Settled;

        emit MarketSettled(_id, yesWon, price);
    }

    function claimMarketFunds(uint256 _id) external {
        Market storage m = markets[_id];
        require(m.state == MarketState.Settled, "Market not settled");

        UserMarketBet storage u = userMarketBets[_id][msg.sender];
        require(!u.claimed, "Already claimed");

        uint256 userStake = m.outcomeYes ? u.yesAmount : u.noAmount;
        require(userStake > 0, "No winning bet");

        uint256 total = m.yesPool + m.noPool;
        uint256 winnersPool = m.outcomeYes ? m.yesPool : m.noPool;
        require(winnersPool > 0, "No winners");

        uint256 payout = (total * userStake) / winnersPool;
        u.claimed = true;

        if (m.paymentToken == NATIVE_TOKEN) {
            (bool sent, ) = payable(msg.sender).call{value: payout}("");
            require(sent, "Transfer failed");
        } else {
            IERC20(m.paymentToken).safeTransfer(msg.sender, payout);
        }

        emit MarketFundsClaimed(_id, msg.sender, payout, m.paymentToken);
    }

    // ============================================================
    // ================== PRICE PREDICTION (LONG/SHORT) ============
    // ============================================================
    enum PredictionState { Active, Closed, Settled }

    struct PricePrediction {
        uint256 id;
        address user;
        uint256 targetPrice;         // target price
        uint256 stake;               // net stake after fee
        uint256 leverage;
        uint256 expiry;
        bool isAbove;                // true = long (price >= target), false = short (price <= target)
        bool won;
        uint256 payout;
        PredictionState state;
        AggregatorV3Interface oracle;
        address paymentToken;
    }

    uint256 public predictionCount;
    mapping(uint256 => PricePrediction) public predictions;

    event PredictionOpened(uint256 indexed id, address indexed user, bool isLong, address paymentToken);
    event PredictionClosed(uint256 indexed id);
    event PredictionSettled(uint256 indexed id, bool won, uint256 payout, int256 finalPrice);
    event PredictionPayoutClaimed(uint256 indexed id, address indexed user, uint256 amount, address paymentToken);

    // Internal core open function used by long & short
    function _openPrediction(
        uint256 _targetPrice,
        uint256 _duration,
        uint256 _leverage,
        bool _isAbove,
        address _oracle,
        address _paymentToken
    ) internal returns (uint256) {
        require(_oracle != address(0), "Oracle required");
        require(_duration > 0, "Invalid duration");
        require(_leverage > 0, "Invalid leverage");
        require(
            _paymentToken == NATIVE_TOKEN || supportedTokens[_paymentToken],
            "Unsupported payment token"
        );

        uint256 amount;
        if (_paymentToken == NATIVE_TOKEN) {
            require(msg.value > 0, "No value sent");
            amount = msg.value;
        } else {
            require(msg.value == 0, "Use token transfer for token bets");
            amount = 0; // Will be handled in token versions
            revert("Use token versions for ERC20");
        }

        (uint256 stake, ) = _applyFee(amount);

        predictionCount++;
        uint256 id = predictionCount;

        predictions[id] = PricePrediction({
            id: id,
            user: msg.sender,
            targetPrice: _targetPrice,
            stake: stake,
            leverage: _leverage,
            expiry: block.timestamp + _duration,
            isAbove: _isAbove,
            won: false,
            payout: 0,
            state: PredictionState.Active,
            oracle: AggregatorV3Interface(_oracle),
            paymentToken: _paymentToken
        });

        emit PredictionOpened(id, msg.sender, _isAbove, _paymentToken);
        return id;
    }

    /// @notice LONG: bet that final price >= targetPrice
    function openLongPrediction(
        uint256 _targetPrice,
        uint256 _duration,
        uint256 _leverage,
        address _oracle,
        address _paymentToken
    ) external payable {
        _openPrediction(_targetPrice, _duration, _leverage, true, _oracle, _paymentToken);
    }

    function openLongPredictionWithToken(
        uint256 _targetPrice,
        uint256 _duration,
        uint256 _leverage,
        address _oracle,
        address _paymentToken,
        uint256 _amount
    ) external {
        require(_paymentToken != NATIVE_TOKEN, "Use openLongPrediction for native");
        require(supportedTokens[_paymentToken], "Token not supported");

        IERC20 token = IERC20(_paymentToken);
        token.safeTransferFrom(msg.sender, address(this), _amount);

        (uint256 stake, ) = _applyFee(_amount);

        predictionCount++;
        uint256 id = predictionCount;

        predictions[id] = PricePrediction({
            id: id,
            user: msg.sender,
            targetPrice: _targetPrice,
            stake: stake,
            leverage: _leverage,
            expiry: block.timestamp + _duration,
            isAbove: true,
            won: false,
            payout: 0,
            state: PredictionState.Active,
            oracle: AggregatorV3Interface(_oracle),
            paymentToken: _paymentToken
        });

        emit PredictionOpened(id, msg.sender, true, _paymentToken);
    }

    /// @notice SHORT: bet that final price <= targetPrice
    function openShortPrediction(
        uint256 _targetPrice,
        uint256 _duration,
        uint256 _leverage,
        address _oracle,
        address _paymentToken
    ) external payable {
        _openPrediction(_targetPrice, _duration, _leverage, false, _oracle, _paymentToken);
    }

    function openShortPredictionWithToken(
        uint256 _targetPrice,
        uint256 _duration,
        uint256 _leverage,
        address _oracle,
        address _paymentToken,
        uint256 _amount
    ) external {
        require(_paymentToken != NATIVE_TOKEN, "Use openShortPrediction for native");
        require(supportedTokens[_paymentToken], "Token not supported");

        IERC20 token = IERC20(_paymentToken);
        token.safeTransferFrom(msg.sender, address(this), _amount);

        (uint256 stake, ) = _applyFee(_amount);

        predictionCount++;
        uint256 id = predictionCount;

        predictions[id] = PricePrediction({
            id: id,
            user: msg.sender,
            targetPrice: _targetPrice,
            stake: stake,
            leverage: _leverage,
            expiry: block.timestamp + _duration,
            isAbove: false,
            won: false,
            payout: 0,
            state: PredictionState.Active,
            oracle: AggregatorV3Interface(_oracle),
            paymentToken: _paymentToken
        });

        emit PredictionOpened(id, msg.sender, false, _paymentToken);
    }

    /// @notice Permissionless - anyone can close prediction after expiry
    function closePrediction(uint256 _id) external {
        PricePrediction storage p = predictions[_id];
        require(p.state == PredictionState.Active, "Not active");
        require(block.timestamp >= p.expiry, "Too early");

        p.state = PredictionState.Closed;
        emit PredictionClosed(_id);
    }

    /// @notice Permissionless - anyone can settle using Chainlink oracle
    function settlePrediction(uint256 _id) external {
        PricePrediction storage p = predictions[_id];
        require(p.state == PredictionState.Closed, "Not closed");

        (
            ,
            int256 price,
            ,
            uint256 updatedAt,
            
        ) = p.oracle.latestRoundData();

        // Validate Chainlink oracle data
        require(price > 0, "Invalid price");
        require(updatedAt > 0, "Round not complete");
        // Allow up to 2 hours for fork testing (real mainnet should be < 1 hour)
        require(block.timestamp >= updatedAt && block.timestamp - updatedAt <= 7200, "Price data too stale");

        bool win = p.isAbove ? price >= int256(p.targetPrice) : price <= int256(p.targetPrice);
        uint256 payout = 0;

        if (win) {
            // simple payoff: 2x * leverage * stake, capped by contract balance
            if (p.paymentToken == NATIVE_TOKEN) {
                payout = p.stake * p.leverage * 2;
                if (payout > address(this).balance) {
                    payout = address(this).balance;
                }
            } else {
                uint256 contractBalance = IERC20(p.paymentToken).balanceOf(address(this));
                payout = p.stake * p.leverage * 2;
                if (payout > contractBalance) {
                    payout = contractBalance;
                }
            }
            p.won = true;
        }

        p.payout = payout;
        p.state = PredictionState.Settled;

        emit PredictionSettled(_id, win, payout, price);
    }

    function claimPredictionPayout(uint256 _id) external {
        PricePrediction storage p = predictions[_id];
        require(p.state == PredictionState.Settled, "Not settled");
        require(p.user == msg.sender, "Not your prediction");
        require(p.payout > 0, "No payout");

        uint256 amount = p.payout;
        p.payout = 0; // prevent re-entrancy

        if (p.paymentToken == NATIVE_TOKEN) {
            (bool sent, ) = payable(msg.sender).call{value: amount}("");
            require(sent, "Transfer failed");
        } else {
            IERC20(p.paymentToken).safeTransfer(msg.sender, amount);
        }

        emit PredictionPayoutClaimed(_id, msg.sender, amount, p.paymentToken);
    }

    // ============================================================
    // ========================== ADMIN =========================
    // ============================================================
    function _applyFee(uint256 amt) internal view returns (uint256 out, uint256 fee) {
        fee = (amt * feeBps) / 10000;
        out = amt - fee;
    }

    function setFeeBps(uint256 _feeBps) external onlyOwner {
        require(_feeBps <= 1000, "Fee too high"); // max 10%
        feeBps = _feeBps;
    }

    function addSupportedToken(address _token) external onlyOwner {
        require(_token != NATIVE_TOKEN, "Cannot add native token");
        supportedTokens[_token] = true;
    }

    function removeSupportedToken(address _token) external onlyOwner {
        supportedTokens[_token] = false;
    }

    function withdrawFees(address payable _to, uint256 _amount) external onlyOwner {
        require(_to != address(0), "Zero address");
        require(_amount <= address(this).balance, "Insufficient balance");
        (bool sent, ) = _to.call{value: _amount}("");
        require(sent, "Withdraw failed");
    }

    function withdrawTokenFees(address _token, address _to, uint256 _amount) external onlyOwner {
        require(_to != address(0), "Zero address");
        IERC20(_token).safeTransfer(_to, _amount);
    }

    receive() external payable {}
}

