// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/// @title VanishingToken — LOCAL CHAIN ONLY — TEST FIXTURE
/// @notice Shows the "flash and vanish" illusion with real code. A balance
///         appears, then the same balance goes away.
///
///         The point to notice: the holder does nothing. The token owner sets
///         the balance, then removes it, without the holder's permission. So
///         the balance was never the holder's money. This is the exact power
///         that real scam tokens use (owner-set-balance, burn-from-anyone).
///
///         Use it on your own local chain, with a phone or a second wallet that
///         you control, and tell anyone who watches that it is a demo.
///         Do NOT deploy it on a mainnet.
contract VanishingToken {
    string public name = "Vanishing FUN (DEMO)";
    string public symbol = "FUN";
    uint8 public decimals = 18;

    address public owner;
    uint256 public totalSupply;

    mapping(address => uint256) public balanceOf;

    event Transfer(address indexed from, address indexed to, uint256 value);

    constructor() {
        owner = msg.sender;
    }

    /// @dev The "flash": a balance is written to an address. No ETH moves.
    function flash(address to, uint256 value) external {
        require(msg.sender == owner, "only owner");
        totalSupply += value;
        balanceOf[to] += value;
        emit Transfer(address(0), to, value);
    }

    /// @dev The "vanish": the owner sets the balance back to zero, and the
    ///      holder cannot stop it. This is the scam in one function.
    function unflash(address from) external {
        require(msg.sender == owner, "only owner");
        uint256 value = balanceOf[from];
        require(value > 0, "nothing to remove");
        balanceOf[from] = 0;
        totalSupply -= value;
        emit Transfer(from, address(0), value);
    }
}
