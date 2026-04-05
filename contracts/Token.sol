// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import "@openzeppelin/contracts/token/ERC20/ERC20.sol";

contract WTHEO is ERC20 {
    constructor() ERC20("Wrapped THEO", "WTHEO") { _mint(msg.sender, 100_000_000 * 1e18); }
}
contract WUSDT is ERC20 {
    constructor() ERC20("Wrapped USDT", "WUSDT") { _mint(msg.sender, 100_000_000 * 1e18); }
}
contract WUSDC is ERC20 {
    constructor() ERC20("Wrapped USDC", "WUSDC") { _mint(msg.sender, 100_000_000 * 1e18); }
}
contract WBTC is ERC20 {
    constructor() ERC20("Wrapped BTC", "WBTC") { _mint(msg.sender, 100_000_000 * 1e18); }
}
contract WETH is ERC20 {
    constructor() ERC20("Wrapped ETH", "WETH") { _mint(msg.sender, 100_000_000 * 1e18); }
}
