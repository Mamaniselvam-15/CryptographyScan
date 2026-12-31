// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {AccessControl} from "@openzeppelin/contracts/access/AccessControl.sol";

/// @title ProductRegistry
/// @notice Stores only unit digests, product hashes, the registering wallet and status.
///         No personal or commercial data is written on chain.
contract ProductRegistry is AccessControl {
    bytes32 public constant MANUFACTURER_ROLE = keccak256("MANUFACTURER_ROLE");
    uint256 public constant MAX_BATCH = 50;

    struct Record {
        bytes32 productHash;
        address manufacturer;
        uint64 registeredAt;
        uint64 revokedAt;
    }

    mapping(bytes32 unitId => Record) private records;

    event ManufacturerAuthorized(address indexed manufacturer);
    event ManufacturerRemoved(address indexed manufacturer);
    event ProductRegistered(bytes32 indexed unitId, bytes32 productHash, address indexed manufacturer, uint64 registeredAt);
    event ProductRevoked(bytes32 indexed unitId, address indexed revokedBy, uint64 revokedAt);

    error ZeroValue();
    error AlreadyRegistered(bytes32 unitId);
    error NotRegistered(bytes32 unitId);
    error AlreadyRevoked(bytes32 unitId);
    error NotAllowed();
    error BadBatch();

    constructor(address admin) {
        if (admin == address(0)) revert ZeroValue();
        _grantRole(DEFAULT_ADMIN_ROLE, admin);
    }

    function authorizeManufacturer(address manufacturer) external onlyRole(DEFAULT_ADMIN_ROLE) {
        if (manufacturer == address(0)) revert ZeroValue();
        _grantRole(MANUFACTURER_ROLE, manufacturer);
        emit ManufacturerAuthorized(manufacturer);
    }

    function removeManufacturer(address manufacturer) external onlyRole(DEFAULT_ADMIN_ROLE) {
        _revokeRole(MANUFACTURER_ROLE, manufacturer);
        emit ManufacturerRemoved(manufacturer);
    }

    function registerProduct(bytes32 unitId, bytes32 productHash) external onlyRole(MANUFACTURER_ROLE) {
        _register(unitId, productHash);
    }

    /// @notice Registers up to MAX_BATCH serialized units in one wallet approval. All or nothing.
    function registerProducts(bytes32[] calldata unitIds, bytes32[] calldata productHashes)
        external
        onlyRole(MANUFACTURER_ROLE)
    {
        uint256 n = unitIds.length;
        if (n == 0 || n > MAX_BATCH || n != productHashes.length) revert BadBatch();
        for (uint256 i; i < n; ++i) {
            _register(unitIds[i], productHashes[i]);
        }
    }

    /// @notice Admin, or the still-authorized manufacturer that registered the unit.
    function revokeProduct(bytes32 unitId) external {
        Record storage r = records[unitId];
        if (r.registeredAt == 0) revert NotRegistered(unitId);
        if (r.revokedAt != 0) revert AlreadyRevoked(unitId);
        bool owner = r.manufacturer == msg.sender && hasRole(MANUFACTURER_ROLE, msg.sender);
        if (!owner && !hasRole(DEFAULT_ADMIN_ROLE, msg.sender)) revert NotAllowed();
        r.revokedAt = uint64(block.timestamp);
        emit ProductRevoked(unitId, msg.sender, r.revokedAt);
    }

    function getProduct(bytes32 unitId) external view returns (Record memory) {
        return records[unitId];
    }

    function verifyProduct(bytes32 unitId, bytes32 productHash) external view returns (bool) {
        Record storage r = records[unitId];
        return r.registeredAt != 0 && r.revokedAt == 0 && r.productHash == productHash;
    }

    function isRegistered(bytes32 unitId) external view returns (bool) {
        return records[unitId].registeredAt != 0;
    }

    function isRevoked(bytes32 unitId) external view returns (bool) {
        return records[unitId].revokedAt != 0;
    }

    function _register(bytes32 unitId, bytes32 productHash) private {
        if (unitId == bytes32(0) || productHash == bytes32(0)) revert ZeroValue();
        if (records[unitId].registeredAt != 0) revert AlreadyRegistered(unitId);
        records[unitId] = Record(productHash, msg.sender, uint64(block.timestamp), 0);
        emit ProductRegistered(unitId, productHash, msg.sender, uint64(block.timestamp));
    }
}
