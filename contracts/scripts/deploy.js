const fs = require("fs");
const path = require("path");
const hre = require("hardhat");

async function main() {
  const [admin] = await hre.ethers.getSigners();
  console.log("Deploying contracts with admin:", admin.address);

  const Registry = await hre.ethers.getContractFactory("SignTeachRegistry");
  const registry = await Registry.deploy();
  await registry.waitForDeployment();

  const Escrow = await hre.ethers.getContractFactory("ScholarshipEscrow");
  const escrow = await Escrow.deploy();
  await escrow.waitForDeployment();

  // Seed initial demo scholarship pool on test network (1.0 test ETH)
  const seedTx = await escrow.fundPool({ value: hre.ethers.parseEther("1.0") });
  await seedTx.wait();

  const regAddr = await registry.getAddress();
  const escAddr = await escrow.getAddress();

  const regArtifact = await hre.artifacts.readArtifact("SignTeachRegistry");
  const escArtifact = await hre.artifacts.readArtifact("ScholarshipEscrow");

  const out = {
    network: hre.network.name,
    admin: admin.address,
    registryAddress: regAddr,
    escrowAddress: escAddr,
    registryAbi: regArtifact.abi,
    escrowAbi: escArtifact.abi,
  };

  fs.writeFileSync(path.join(__dirname, "..", "deployed.json"), JSON.stringify(out, null, 2));
  console.log("SignTeachRegistry:", regAddr);
  console.log("ScholarshipEscrow:", escAddr);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
