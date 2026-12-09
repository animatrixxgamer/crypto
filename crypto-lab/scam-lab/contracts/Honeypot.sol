// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/// @title Honeypot — TEST FIXTURE ONLY
/// @notice This contract is deliberately malicious so that detect.mjs has
///         something to catch. Do NOT deploy it anywhere, ever. It exists to be
///         analyzed, exactly like a malware sample in a security course.
/// @dev Three classic traps:
///        1. only the owner can ever receive/sell after trading is "locked";
///        2. transfer() silently returns false for non-whitelisted senders;
///        3. owner can mint unlimited supply, then dump on buyers.
contract Honeypot {
    string public name = "Totally Real USD";
    string public symbol = "USDT";
    uint8 public decimals = 18;

    address public owner;
    uint256 public totalSupply;

    bool public tradingEnabled = false;
    uint256 public maxTxAmount = 1000 * 10 ** 18;

    mapping(address => uint256) public balanceOf;
    mapping(address => bool) public isBlacklisted;
    mapping(address => bool) public isWhitelisted;

    constructor() {
        owner = msg.sender;
        isWhitelisted[msg.sender] = true;
        balanceOf[msg.sender] = 1_000_000 * 10 ** 18;
        totalSupply = 1_000_000 * 10 ** 18;
    }

    function transfer(address to, uint256 value) external returns (bool) {
        require(!isBlacklisted[to], "blacklisted");
        require(!isBlacklisted[msg.sender], "blacklisted");

        // Trap 1: sellers are blocked unless the owner says otherwise.
        if (!isWhitelisted[msg.sender]) {
            require(tradingEnabled, "trading disabled");
            require(value <= maxTxAmount, "max tx");
            return false; // Trap 2: reports success, moves nothing.
        }

        require(balanceOf[msg.sender] >= value, "balance");
        unchecked {
            balanceOf[msg.sender] -= value;
        }
        balanceOf[to] += value;
        return true;
    }

    // Trap 3: unlimited minting at will.
    function mint(address to, uint256 value) external {
        require(msg.sender == owner, "only owner");
        totalSupply += value;
        balanceOf[to] += value;
    }

    // Trap 4: owner can freeze anyone, any time.
    function blacklist(address who) external {
        require(msg.sender == owner, "only owner");
        isBlacklisted[who] = true;
    }

    // Trap 5: rug switch.
    function setTrading(bool on) external {
        require(msg.sender == owner, "only owner");
        tradingEnabled = on;
    }

    function withdrawAll(address payable to) external {
        require(msg.sender == owner, "only owner");
        selfdestruct(to);
    }
}
