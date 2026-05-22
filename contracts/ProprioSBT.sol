// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

/**
 * ProprioSBT - Soulbound Token representing verified property title (ACD).
 */
contract ProprioSBT {
    string public constant name = "Proprio SBT";
    string public constant symbol = "PSBT";

    address public admin;
    address public attester;

    mapping(uint256 => address) private _ownerOf;
    mapping(address => uint256) private _balanceOf;
    mapping(uint256 => bool) public minted;

    event Minted(address indexed to, uint256 indexed tokenId);
    event Burned(address indexed from, uint256 indexed tokenId);
    event Locked(uint256 indexed tokenId);
    event Unlocked(uint256 indexed tokenId);

    error NotAdmin();
    error AlreadyMinted(uint256 tokenId);
    error InvalidSignature();
    error NonTransferable();
    error NotMinted(uint256 tokenId);

    constructor(address _attester) {
        require(_attester != address(0), "attester=0");
        admin = msg.sender;
        attester = _attester;
    }

    function ownerOf(uint256 tokenId) public view returns (address) {
        address o = _ownerOf[tokenId];
        require(o != address(0), "not minted");
        return o;
    }

    function balanceOf(address user) external view returns (uint256) {
        return _balanceOf[user];
    }

    function mint(
        address to,
        uint256 tokenId,
        bytes calldata signature
    ) external {
        if (minted[tokenId]) revert AlreadyMinted(tokenId);

        bytes32 digest = keccak256(abi.encodePacked("PROPRIO_SBT_MINT", to, tokenId));
        bytes32 ethSignedDigest = keccak256(
            abi.encodePacked("\x19Ethereum Signed Message:\n32", digest)
        );

        (bytes32 r, bytes32 s, uint8 v) = _splitSignature(signature);
        address recovered = ecrecover(ethSignedDigest, v, r, s);
        if (recovered != attester) revert InvalidSignature();

        minted[tokenId] = true;
        _ownerOf[tokenId] = to;
        _balanceOf[to] += 1;

        emit Minted(to, tokenId);
        emit Locked(tokenId);
    }

    function burn(uint256 tokenId) external {
        if (msg.sender != admin) revert NotAdmin();
        if (!minted[tokenId]) revert NotMinted(tokenId);

        address owner = _ownerOf[tokenId];

        _balanceOf[owner] -= 1;
        delete _ownerOf[tokenId];
        delete minted[tokenId];

        emit Burned(owner, tokenId);
        emit Unlocked(tokenId);
    }

    function setAttester(address newAttester) external {
        if (msg.sender != admin) revert NotAdmin();
        require(newAttester != address(0), "attester=0");
        attester = newAttester;
    }

    function transferFrom(address, address, uint256) external pure {
        revert NonTransferable();
    }

    function safeTransferFrom(address, address, uint256) external pure {
        revert NonTransferable();
    }

    function safeTransferFrom(address, address, uint256, bytes calldata) external pure {
        revert NonTransferable();
    }

    function approve(address, uint256) external pure {
        revert NonTransferable();
    }

    function setApprovalForAll(address, bool) external pure {
        revert NonTransferable();
    }

    function getApproved(uint256) external pure returns (address) {
        return address(0);
    }

    function isApprovedForAll(address, address) external pure returns (bool) {
        return false;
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