// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/**
 * @title SignTeachRegistry
 * @notice Stores ONLY anonymized teacher keys and certificate hashes + revocation state.
 *         Never stores names, marks, or documents on-chain.
 */
contract SignTeachRegistry {
    address public immutable admin;

    struct CertificateRecord {
        bytes32 courseKey;
        uint64 issuedAt;
        bool exists;
        bool revoked;
    }

    mapping(bytes32 => bool) public approvedTeachers;
    mapping(bytes32 => CertificateRecord) private certificates;

    event TeacherApprovalUpdated(bytes32 indexed teacherKey, bool approved);
    event CertificateIssued(bytes32 indexed certHash, bytes32 indexed courseKey, uint64 issuedAt);
    event CertificateRevoked(bytes32 indexed certHash, uint64 revokedAt);

    modifier onlyAdmin() {
        require(msg.sender == admin, "Only admin allowed");
        _;
    }

    constructor() {
        admin = msg.sender;
    }

    function setTeacherApproval(bytes32 teacherKey, bool approved) external onlyAdmin {
        require(teacherKey != bytes32(0), "Invalid teacher key");
        approvedTeachers[teacherKey] = approved;
        emit TeacherApprovalUpdated(teacherKey, approved);
    }

    function issueCertificate(bytes32 certHash, bytes32 courseKey) external onlyAdmin {
        require(certHash != bytes32(0), "Invalid cert hash");
        require(!certificates[certHash].exists, "Certificate already issued");
        uint64 ts = uint64(block.timestamp);
        certificates[certHash] = CertificateRecord({
            courseKey: courseKey,
            issuedAt: ts,
            exists: true,
            revoked: false
        });
        emit CertificateIssued(certHash, courseKey, ts);
    }

    function revokeCertificate(bytes32 certHash) external onlyAdmin {
        CertificateRecord storage rec = certificates[certHash];
        require(rec.exists, "Certificate not found");
        require(!rec.revoked, "Already revoked");
        rec.revoked = true;
        emit CertificateRevoked(certHash, uint64(block.timestamp));
    }

    function verifyCertificate(bytes32 certHash)
        external
        view
        returns (bool valid, bool exists, bool revoked, uint64 issuedAt, bytes32 courseKey)
    {
        CertificateRecord memory rec = certificates[certHash];
        return (rec.exists && !rec.revoked, rec.exists, rec.revoked, rec.issuedAt, rec.courseKey);
    }
}
