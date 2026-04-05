// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import "@openzeppelin/contracts/token/ERC20/ERC20.sol";
import "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import "@openzeppelin/contracts/utils/math/Math.sol";

/**
 * @title AMMPair
 * @notice Uniswap V2 style AMM pair with 1% swap fee.
 *         LP tokens are minted/burned on add/remove liquidity.
 */
contract AMMPair is ERC20, ReentrancyGuard {
    using SafeERC20 for IERC20;

    IERC20 public immutable token0;
    IERC20 public immutable token1;
    address public factory;

    uint256 public reserve0;
    uint256 public reserve1;

    uint256 public constant FEE_NUMERATOR = 99;   // 1% fee → keep 99%
    uint256 public constant FEE_DENOMINATOR = 100;
    uint256 public constant MINIMUM_LIQUIDITY = 1000;

    // Fee accumulator (sent to factory owner)
    uint256 public feeAccumulated0;
    uint256 public feeAccumulated1;

    event Mint(address indexed sender, uint256 amount0, uint256 amount1, uint256 liquidity);
    event Burn(address indexed sender, uint256 amount0, uint256 amount1, uint256 liquidity);
    event Swap(address indexed sender, uint256 amountIn, address tokenIn, uint256 amountOut, address tokenOut);
    event Sync(uint256 reserve0, uint256 reserve1);

    constructor(address _token0, address _token1) ERC20("AMM-LP", "ALP") {
        require(_token0 != _token1, "identical tokens");
        (token0, token1) = _token0 < _token1
            ? (IERC20(_token0), IERC20(_token1))
            : (IERC20(_token1), IERC20(_token0));
        factory = msg.sender;
    }

    // ─────────────── ADD LIQUIDITY ───────────────

    function addLiquidity(uint256 amount0, uint256 amount1) external nonReentrant returns (uint256 liquidity) {
        require(amount0 > 0 && amount1 > 0, "zero amounts");

        token0.safeTransferFrom(msg.sender, address(this), amount0);
        token1.safeTransferFrom(msg.sender, address(this), amount1);

        uint256 _totalSupply = totalSupply();

        if (_totalSupply == 0) {
            liquidity = Math.sqrt(amount0 * amount1) - MINIMUM_LIQUIDITY;
            _mint(address(1), MINIMUM_LIQUIDITY); // lock minimum
        } else {
            liquidity = Math.min(
                (amount0 * _totalSupply) / reserve0,
                (amount1 * _totalSupply) / reserve1
            );
        }

        require(liquidity > 0, "insufficient liquidity minted");
        _mint(msg.sender, liquidity);

        reserve0 += amount0;
        reserve1 += amount1;

        emit Mint(msg.sender, amount0, amount1, liquidity);
        emit Sync(reserve0, reserve1);
    }

    // ─────────────── REMOVE LIQUIDITY ───────────────

    function removeLiquidity(uint256 liquidity) external nonReentrant returns (uint256 amount0, uint256 amount1) {
        require(liquidity > 0, "zero liquidity");
        require(balanceOf(msg.sender) >= liquidity, "insufficient LP");

        uint256 _totalSupply = totalSupply();
        amount0 = (liquidity * reserve0) / _totalSupply;
        amount1 = (liquidity * reserve1) / _totalSupply;
        require(amount0 > 0 && amount1 > 0, "insufficient amounts");

        _burn(msg.sender, liquidity);

        reserve0 -= amount0;
        reserve1 -= amount1;

        token0.safeTransfer(msg.sender, amount0);
        token1.safeTransfer(msg.sender, amount1);

        emit Burn(msg.sender, amount0, amount1, liquidity);
        emit Sync(reserve0, reserve1);
    }

    // ─────────────── SWAP ───────────────

    function swap(address tokenIn, uint256 amountIn, uint256 amountOutMin) external nonReentrant returns (uint256 amountOut) {
        require(amountIn > 0, "zero input");
        require(tokenIn == address(token0) || tokenIn == address(token1), "invalid token");

        bool isToken0 = tokenIn == address(token0);
        (IERC20 _tokenIn, IERC20 _tokenOut, uint256 _reserveIn, uint256 _reserveOut) = isToken0
            ? (token0, token1, reserve0, reserve1)
            : (token1, token0, reserve1, reserve0);

        _tokenIn.safeTransferFrom(msg.sender, address(this), amountIn);

        // 1% fee: amountInWithFee = amountIn * 99 / 100
        uint256 amountInWithFee = (amountIn * FEE_NUMERATOR) / FEE_DENOMINATOR;
        uint256 fee = amountIn - amountInWithFee;

        // x * y = k (constant product)
        amountOut = (amountInWithFee * _reserveOut) / (_reserveIn + amountInWithFee);
        require(amountOut >= amountOutMin, "slippage exceeded");
        require(amountOut > 0 && amountOut < _reserveOut, "insufficient output");

        _tokenOut.safeTransfer(msg.sender, amountOut);

        // Update reserves
        if (isToken0) {
            reserve0 = reserve0 + amountIn;  // includes fee
            reserve1 = reserve1 - amountOut;
            feeAccumulated0 += fee;
        } else {
            reserve1 = reserve1 + amountIn;
            reserve0 = reserve0 - amountOut;
            feeAccumulated1 += fee;
        }

        emit Swap(msg.sender, amountIn, tokenIn, amountOut, address(_tokenOut));
        emit Sync(reserve0, reserve1);
    }

    // ─────────────── VIEW ───────────────

    function getAmountOut(address tokenIn, uint256 amountIn) external view returns (uint256) {
        bool isToken0 = tokenIn == address(token0);
        (uint256 _reserveIn, uint256 _reserveOut) = isToken0
            ? (reserve0, reserve1)
            : (reserve1, reserve0);
        if (_reserveIn == 0 || _reserveOut == 0) return 0;
        uint256 amountInWithFee = (amountIn * FEE_NUMERATOR) / FEE_DENOMINATOR;
        return (amountInWithFee * _reserveOut) / (_reserveIn + amountInWithFee);
    }

    function getReserves() external view returns (uint256, uint256) {
        return (reserve0, reserve1);
    }
}
