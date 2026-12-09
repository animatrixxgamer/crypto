// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/// @title PermissionTrapToken — LOCAL CHAIN AND TESTNETS ONLY — TEST FIXTURE
/// @notice Models the TRON "permission trap" (the Free Recovery Phrase scam) on
///         an EVM chain, so the failure and the revert reason can be read.
///
///         On TRON, an account has an "owner permission": the key allowed to
///         sign transfers. A scammer can create a wallet, keep that permission
///         and give away the mnemonic. The victim sees a real balance but every
///         transfer fails, because the victim's key has no permission.
///
///         This contract copies that model: a balance is credited to an
///         address, and a separate `ownerPermission` key controls spending.
///
///         Do NOT deploy this on a mainnet. The demo script refuses mainnets.
contract PermissionTrapToken {
    string public name = "Tether USD (SAMPLE)";
    string public symbol = "USDT";
    uint8 public decimals = 18;

    address public deployer;
    uint256 public totalSupply;

    mapping(address => uint256) public balanceOf;
    /// @dev Who can sign a transfer for this account. address(0) means "self".
    mapping(address => address) public ownerPermission;

    event Transfer(address indexed from, address indexed to, uint256 value);
    event PermissionSet(address indexed account, address indexed key);

    constructor() {
        deployer = msg.sender;
    }

    /// @dev The scammer credits the victim's address, so it "has money".
    function credit(address who, uint256 amount) external {
        require(msg.sender == deployer, "only deployer");
        totalSupply += amount;
        balanceOf[who] += amount;
        emit Transfer(address(0), who, amount);
    }

    /// @dev Same as TRON's AccountPermissionUpdate: hand the owner key to
    ///      someone else. The account keeps its balance and loses control.
    function setOwnerPermission(address account, address key) external {
        require(msg.sender == deployer, "only deployer");
        ownerPermission[account] = key;
        emit PermissionSet(account, key);
    }

    /// @dev Normal transfer. Fails for an account whose permission is held
    ///      by another key — this is the victim's experience.
    function transfer(address to, uint256 value) external returns (bool) {
        address permitted = ownerPermission[msg.sender];
        if (permitted != address(0) && permitted != msg.sender) {
            revert(
                string.concat(
                    "PERMISSION_DENIED: owner permission for this account is held by ",
                    toHexString(permitted),
                    " - your key cannot sign for it"
                )
            );
        }
        _move(msg.sender, to, value);
        return true;
    }

    /// @dev The permission holder signs for someone else's account.
    ///      The scammer uses this to take the balance.
    function spendFrom(address from, address to, uint256 value) external returns (bool) {
        require(
            ownerPermission[from] == msg.sender,
            "not the permission holder for that account"
        );
        _move(from, to, value);
        return true;
    }

    function _move(address from, address to, uint256 value) internal {
        require(balanceOf[from] >= value, "insufficient balance");
        unchecked {
            balanceOf[from] -= value;
        }
        balanceOf[to] += value;
        emit Transfer(from, to, value);
    }

    function toHexString(address a) internal pure returns (string memory) {
        bytes memory alphabet = "0123456789abcdef";
        bytes20 b = bytes20(a);
        bytes memory out = new bytes(42);
        out[0] = "0";
        out[1] = "x";
        for (uint256 i = 0; i < 20; i++) {
            out[2 + i * 2] = alphabet[uint8(b[i] >> 4)];
            out[3 + i * 2] = alphabet[uint8(b[i] & 0x0f)];
        }
        return string(out);
    }
}
