const { expect } = require("chai");
const { ethers } = require("hardhat");

describe("SignTeach Smart Contracts", function () {
  async function deployFixture() {
    const [admin, other, sponsor, studentWallet] = await ethers.getSigners();
    const Registry = await ethers.getContractFactory("SignTeachRegistry");
    const registry = await Registry.deploy();

    const Escrow = await ethers.getContractFactory("ScholarshipEscrow");
    const escrow = await Escrow.deploy();

    return { registry, escrow, admin, other, sponsor, studentWallet };
  }

  it("allows only admin to approve teachers, issue certificates, and revoke them", async function () {
    const { registry, other } = await deployFixture();
    const teacherKey = ethers.keccak256(ethers.toUtf8Bytes("teacher:1"));
    const certHash = ethers.keccak256(ethers.toUtf8Bytes("cert:abc:1"));
    const courseKey = ethers.keccak256(ethers.toUtf8Bytes("course:math-8"));

    await expect(registry.connect(other).setTeacherApproval(teacherKey, true)).to.be.revertedWith("Only admin allowed");
    await registry.setTeacherApproval(teacherKey, true);
    expect(await registry.approvedTeachers(teacherKey)).to.equal(true);

    await expect(registry.connect(other).issueCertificate(certHash, courseKey)).to.be.revertedWith("Only admin allowed");
    await registry.issueCertificate(certHash, courseKey);

    let res = await registry.verifyCertificate(certHash);
    expect(res.valid).to.equal(true);
    expect(res.exists).to.equal(true);
    expect(res.revoked).to.equal(false);

    await expect(registry.connect(other).revokeCertificate(certHash)).to.be.revertedWith("Only admin allowed");
    await registry.revokeCertificate(certHash);

    res = await registry.verifyCertificate(certHash);
    expect(res.valid).to.equal(false);
    expect(res.exists).to.equal(true);
    expect(res.revoked).to.equal(true);
  });

  it("funds scholarship escrow and releases test ETH only once per student by admin", async function () {
    const { escrow, other, sponsor, studentWallet } = await deployFixture();
    const studentKey = ethers.keccak256(ethers.toUtf8Bytes("student:42"));
    const payout = ethers.parseEther("0.25");

    await escrow.connect(sponsor).fundPool({ value: ethers.parseEther("1.0") });
    expect(await escrow.poolBalance()).to.equal(ethers.parseEther("1.0"));

    await expect(
      escrow.connect(other).releaseScholarship(studentKey, studentWallet.address, payout)
    ).to.be.revertedWith("Only admin allowed");

    const before = await ethers.provider.getBalance(studentWallet.address);
    await escrow.releaseScholarship(studentKey, studentWallet.address, payout);
    const after = await ethers.provider.getBalance(studentWallet.address);

    expect(after - before).to.equal(payout);
    expect(await escrow.claimed(studentKey)).to.equal(true);

    await expect(
      escrow.releaseScholarship(studentKey, studentWallet.address, payout)
    ).to.be.revertedWith("Scholarship already claimed for student");
  });
});
