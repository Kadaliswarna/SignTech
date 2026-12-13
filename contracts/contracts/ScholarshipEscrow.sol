// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/**
 * @title ScholarshipEscrow
 * @notice Holds test funds from sponsors and releases a milestone scholarship
 *         only once per anonymized studentKey when confirmed by the admin.
 *         Never stores names, marks, or documents on-chain.
 */
contract ScholarshipEscrow {
    address public immutable admin;
    uint256 public totalFunded;
    uint256 public totalReleased;

    mapping(bytes32 => bool) public claimed;

    event PoolFunded(address indexed sponsor, uint256 amount);
    event ScholarshipReleased(bytes32 indexed studentKey, address indexed recipient, uint256 amount);

    modifier onlyAdmin() {
        require(msg.sender == admin, "Only admin allowed");
        _;
    }

    constructor() {
        admin = msg.sender;
    }

    receive() external payable {
        fundPool();
    }

    function fundPool() public payable {
        require(msg.value > 0, "Amount must be > 0");
        totalFunded += msg.value;
        emit PoolFunded(msg.sender, msg.value);
    }

    function releaseScholarship(
        bytes32 studentKey,
        address payable recipient,
        uint256 amount
    ) external onlyAdmin {
        require(studentKey != bytes32(0), "Invalid student key");
        require(recipient != address(0), "Invalid recipient");
        require(amount > 0, "Invalid amount");
        require(!claimed[studentKey], "Scholarship already claimed for student");
        require(address(this).balance >= amount, "Insufficient escrow balance");

        claimed[studentKey] = true;
        totalReleased += amount;

        (bool ok, ) = recipient.call{value: amount}("");
        require(ok, "Transfer failed");

        emit ScholarshipReleased(studentKey, recipient, amount);
    }

    function poolBalance() external view returns (uint256) {
        return address(this).balance;
    }
}
