// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

contract SecurePortfolio {
    struct Portfolio {
        string ipfsCID;
        bytes32 portfolioHash;
        uint64 createdAt;
        uint64 updatedAt;
        uint256 version;
    }

    mapping(address => Portfolio[]) private history;
    mapping(address => mapping(address => bool)) private permissions;
    mapping(address => mapping(address => bool)) public accessRequested;

    event PortfolioCreated(address indexed candidate, uint256 indexed version, string ipfsCID, bytes32 portfolioHash);
    event PortfolioUpdated(address indexed candidate, uint256 indexed version, string ipfsCID, bytes32 portfolioHash);
    event AccessRequested(address indexed candidate, address indexed recruiter);
    event RecruiterAuthorized(address indexed candidate, address indexed recruiter);
    event RecruiterRevoked(address indexed candidate, address indexed recruiter);
    event PortfolioVerified(address indexed candidate, address indexed verifier, uint256 indexed version, bool valid);

    modifier canRead(address candidate) {
        require(history[candidate].length != 0, "Portfolio not found");
        require(msg.sender == candidate || permissions[candidate][msg.sender], "Recruiter not authorized");
        _;
    }

    function createPortfolio(string calldata ipfsCID, bytes32 portfolioHash) external {
        require(history[msg.sender].length == 0, "Portfolio already exists");
        _addVersion(ipfsCID, portfolioHash);
        emit PortfolioCreated(msg.sender, 1, ipfsCID, portfolioHash);
    }

    function updatePortfolio(string calldata ipfsCID, bytes32 portfolioHash) external {
        require(history[msg.sender].length != 0, "Portfolio not found");
        require(_latest(msg.sender).portfolioHash != portfolioHash, "Portfolio unchanged");
        uint256 version = _addVersion(ipfsCID, portfolioHash);
        emit PortfolioUpdated(msg.sender, version, ipfsCID, portfolioHash);
    }

    function requestAccess(address candidate) external {
        require(history[candidate].length != 0, "Portfolio not found");
        require(candidate != msg.sender && !permissions[candidate][msg.sender], "Already has access");
        require(!accessRequested[candidate][msg.sender], "Request pending");
        accessRequested[candidate][msg.sender] = true;
        emit AccessRequested(candidate, msg.sender);
    }

    function authorizeRecruiter(address recruiter) external {
        require(history[msg.sender].length != 0, "Portfolio not found");
        require(recruiter != address(0) && recruiter != msg.sender, "Invalid recruiter");
        require(!permissions[msg.sender][recruiter], "Already authorized");
        delete accessRequested[msg.sender][recruiter];
        permissions[msg.sender][recruiter] = true;
        emit RecruiterAuthorized(msg.sender, recruiter);
    }

    function revokeRecruiter(address recruiter) external {
        require(permissions[msg.sender][recruiter], "Recruiter not authorized");
        delete permissions[msg.sender][recruiter];
        emit RecruiterRevoked(msg.sender, recruiter);
    }

    function isRecruiterAuthorized(address candidate, address recruiter) external view returns (bool) {
        return permissions[candidate][recruiter];
    }

    function getPortfolio(address candidate) external view canRead(candidate) returns (Portfolio memory) {
        return _latest(candidate);
    }

    function getPortfolioHistory(address candidate) external view canRead(candidate) returns (Portfolio[] memory) {
        return history[candidate];
    }

    function isPortfolioHashValid(address candidate, bytes32 hash) external view canRead(candidate) returns (bool) {
        return _latest(candidate).portfolioHash == hash;
    }

    function verifyPortfolio(address candidate, bytes32 hash) external canRead(candidate) returns (bool valid) {
        Portfolio storage portfolio = _latest(candidate);
        valid = portfolio.portfolioHash == hash;
        emit PortfolioVerified(candidate, msg.sender, portfolio.version, valid);
    }

    function _addVersion(string calldata ipfsCID, bytes32 portfolioHash) private returns (uint256 version) {
        uint256 cidLength = bytes(ipfsCID).length;
        require(cidLength >= 32 && cidLength <= 128 && portfolioHash != bytes32(0), "Invalid metadata");
        Portfolio[] storage versions = history[msg.sender];
        uint64 nowAt = uint64(block.timestamp);
        uint64 createdAt = versions.length == 0 ? nowAt : versions[0].createdAt;
        version = versions.length + 1;
        versions.push(Portfolio(ipfsCID, portfolioHash, createdAt, nowAt, version));
    }

    function _latest(address candidate) private view returns (Portfolio storage) {
        return history[candidate][history[candidate].length - 1];
    }
}
