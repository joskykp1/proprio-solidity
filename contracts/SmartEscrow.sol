// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

interface IAttestationRegistry {
    function verified(bytes32 docHash) external view returns (bool);
}

/**
 * Smart Escrow for property transactions (Côte d'Ivoire ACD model).
 */
contract SmartEscrow {
    address public immutable arbitrator;
    address public immutable beneficiary;
    address public immutable giver;

    IAttestationRegistry public immutable registry;
    bytes32 public immutable requiredDocHash;

    uint256 public depositAmount;   // renamed to avoid conflict with deposit()
    bool public isConfirmed;
    bool public withdrawn;

    event Deposited(address indexed from, uint256 amount);
    event Confirmed(address indexed by);
    event Released(address indexed to, uint256 amount);
    event Refunded(address indexed to, uint256 amount);

    error NotGiver();
    error NotBeneficiary();
    error NotArbitrator();
    error AlreadyDeposited();
    error NoDeposit();
    error AlreadyConfirmed();
    error NotConfirmed();
    error DocNotVerified();
    error AlreadyWithdrawn();
    error TransferFailed();

    constructor(
        address _arbitrator,
        address _giver,
        address _beneficiary,
        address _registry,
        bytes32 _requiredDocHash
    ) {
        require(_arbitrator != address(0), "arbitrator=0");
        require(_giver != address(0), "giver=0");
        require(_beneficiary != address(0), "beneficiary=0");
        require(_registry != address(0), "registry=0");

        arbitrator = _arbitrator;
        giver = _giver;
        beneficiary = _beneficiary;
        registry = IAttestationRegistry(_registry);
        requiredDocHash = _requiredDocHash;
    }

    modifier onlyGiver() {
        if (msg.sender != giver) revert NotGiver();
        _;
    }

    modifier onlyBeneficiary() {
        if (msg.sender != beneficiary) revert NotBeneficiary();
        _;
    }

    modifier onlyArbitrator() {
        if (msg.sender != arbitrator) revert NotArbitrator();
        _;
    }

    function deposit() external payable onlyGiver {
        if (depositAmount > 0) revert AlreadyDeposited();
        if (msg.value == 0) revert NoDeposit();

        depositAmount = msg.value;
        emit Deposited(msg.sender, msg.value);
    }

    function confirmReceipt() external onlyBeneficiary {
        if (depositAmount == 0) revert NoDeposit();
        if (isConfirmed) revert AlreadyConfirmed();

        isConfirmed = true;
        emit Confirmed(msg.sender);
    }

    function release() external onlyArbitrator {
        if (withdrawn) revert AlreadyWithdrawn();
        if (!isConfirmed) revert NotConfirmed();
        if (!registry.verified(requiredDocHash)) revert DocNotVerified();

        uint256 amount = depositAmount;
        withdrawn = true;

        (bool success, ) = beneficiary.call{value: amount}("");
        if (!success) revert TransferFailed();

        emit Released(beneficiary, amount);
    }

    function refund() external onlyArbitrator {
        if (withdrawn) revert AlreadyWithdrawn();
        if (depositAmount == 0) revert NoDeposit();

        uint256 amount = depositAmount;
        withdrawn = true;

        (bool success, ) = giver.call{value: amount}("");
        if (!success) revert TransferFailed();

        emit Refunded(giver, amount);
    }

    function canRelease() external view returns (bool) {
        return !withdrawn && isConfirmed && registry.verified(requiredDocHash);
    }
}