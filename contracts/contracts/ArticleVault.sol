// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;
contract ArticleVault {
    enum Status { ORIGINAL, MODIFIED, UNAVAILABLE, RESTORED }
    struct Version { bytes32 contentHash; uint256 recordedAt; address recorder; Status status; }
    address public immutable owner;
    mapping(address => bool) public recorders;
    mapping(bytes32 => Version[]) private versions;
    mapping(bytes32 => mapping(address => bool)) public registrants;
    event ArticleRegistered(bytes32 indexed articleId, address indexed registrant, bytes32 contentHash);
    event RegistrantAdded(bytes32 indexed articleId, address indexed registrant);
    event VersionRecorded(bytes32 indexed articleId, uint256 version, bytes32 contentHash, Status status);
    constructor() { owner = msg.sender; recorders[msg.sender] = true; }
    function setRecorderAuthorization(address account, bool allowed) external { require(msg.sender == owner,"owner only"); recorders[account] = allowed; }
    function registerArticle(bytes32 id, bytes32 hash) external {
        require(versions[id].length == 0,"already registered");
        require(hash != bytes32(0),"empty hash");
        versions[id].push(Version(hash,block.timestamp,msg.sender,Status.ORIGINAL));
        registrants[id][msg.sender] = true;
        emit ArticleRegistered(id,msg.sender,hash);
    }
    function addRegistrant(bytes32 id) external {
        require(versions[id].length > 0,"not found");
        require(!registrants[id][msg.sender],"already joined");
        registrants[id][msg.sender] = true;
        emit RegistrantAdded(id,msg.sender);
    }
    function recordVersion(bytes32 id, uint256 expectedCount, bytes32 hash, Status status) external {
        require(recorders[msg.sender],"recorder only");
        uint256 count = versions[id].length;
        require(count > 0 && count == expectedCount,"stale version");
        Version memory last = versions[id][count-1];
        require(status != Status.ORIGINAL,"invalid status");
        if (status == Status.UNAVAILABLE) require(last.status != Status.UNAVAILABLE && hash == last.contentHash,"invalid unavailable");
        else if (status == Status.RESTORED) require(last.status == Status.UNAVAILABLE && hash != bytes32(0),"invalid restored");
        else require(last.status != Status.UNAVAILABLE && hash != last.contentHash && hash != bytes32(0),"unchanged");
        versions[id].push(Version(hash,block.timestamp,msg.sender,status));
        emit VersionRecorded(id,count,hash,status);
    }
    function getVersionCount(bytes32 id) external view returns(uint256) { return versions[id].length; }
    function getArticle(bytes32 id) external view returns(address registrant,uint256 registeredAt,uint256 versionCount) {
        require(versions[id].length > 0,"not found");
        Version memory first = versions[id][0];
        return (first.recorder,first.recordedAt,versions[id].length);
    }
    function getVersion(bytes32 id,uint256 n) external view returns(Version memory) { return versions[id][n]; }
    function verifyVersion(bytes32 id,uint256 n,bytes32 hash) external view returns(bool) { return versions[id][n].contentHash == hash; }
}
