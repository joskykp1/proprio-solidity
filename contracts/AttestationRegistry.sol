// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

/**
 * AttestationRegistry - On-chain registry of verified off-chain legal documents (ACD).
 */
contract AttestationRegistry {
    address public admin;
    address public attester;

    mapping(bytes32 => bool) public verified;
    mapping(bytes32 => uint256) public verifiedAt;
    mapping(bytes32 => uint256) public expiresAt;

    event Verified(bytes32 indexed docHash, address indexed by, uint256 timestamp);
    event Revoked(bytes32 indexed docHash, address indexed by, uint256 timestamp);
    event AttesterUpdated(address indexed oldAttester, address indexed newAttester);

    error NotAdmin();
    error InvalidSignature();
    error AlreadyVerified(bytes32 docHash);
    error NotVerified(bytes32 docHash);

    constructor(address _attester) {
        require(_attester != address(0), "attester=0");
        admin = msg.sender;
        attester = _attester;
    }

    function setAttester(address newAttester) external {
        if (msg.sender != admin) revert NotAdmin();
        require(newAttester != address(0), "attester=0");
        address old = attester;
        attester = newAttester;
        emit AttesterUpdated(old, newAttester);
    }

    function verify(bytes32 docHash, bytes calldata signature) external {
        if (verified[docHash]) revert AlreadyVerified(docHash);

        bytes32 digest = keccak256(abi.encodePacked("PROPRIO_DOC_VERIFY", docHash));
        bytes32 ethSignedDigest = keccak256(
            abi.encodePacked("\x19Ethereum Signed Message:\n32", digest)
        );

        (bytes32 r, bytes32 s, uint8 v) = _splitSignature(signature);
        address recovered = ecrecover(ethSignedDigest, v, r, s);
        if (recovered != attester) revert InvalidSignature();

        verified[docHash] = true;
        verifiedAt[docHash] = block.timestamp;

        emit Verified(docHash, msg.sender, block.timestamp);
    }

    function revoke(bytes32 docHash) external {
        if (msg.sender != admin) revert NotAdmin();
        if (!verified[docHash]) revert NotVerified(docHash);

        verified[docHash] = false;
        verifiedAt[docHash] = 0;

        emit Revoked(docHash, msg.sender, block.timestamp);
    }

    function setExpiration(bytes32 docHash, uint256 timestamp) external {
        if (msg.sender != admin) revert NotAdmin();
        if (!verified[docHash]) revert NotVerified(docHash);
        expiresAt[docHash] = timestamp;
    }

    function isValid(bytes32 docHash) external view returns (bool) {
        if (!verified[docHash]) return false;
        if (expiresAt[docHash] != 0 && block.timestamp > expiresAt[docHash]) return false;
        return true;
    }

    function _splitSignature(bytes calldata sig)
        internal
        pure
        returns (bytes32 r, bytes32 s, uint8 v)
    {
        require(sig.length == 65, "sig length");
        assembly {
            r := calldataload(sig.offset)
            s := calldataload(add(sig.offset, 32))
            v := byte(0, calldataload(add(sig.offset, 64)))
        }
        if (v < 27) v += 27;
    }
}