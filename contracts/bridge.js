const fs = require("fs");
const path = require("path");
const express = require("express");
const { ethers } = require("ethers");

const RPC_URL = process.env.HARDHAT_RPC_URL || "http://127.0.0.1:8545";
const PORT = Number(process.env.PORT || process.env.CHAIN_BRIDGE_PORT || 8546);
const HOST = process.env.BRIDGE_HOST || (process.env.RAILWAY_ENVIRONMENT ? "::" : "127.0.0.1");
const DEPLOYED_PATH = path.join(__dirname, "deployed.json");

function loadContracts(signerOrProvider) {
  if (!fs.existsSync(DEPLOYED_PATH)) {
    throw new Error("Contracts not deployed yet. Run: npm run deploy");
  }
  const d = JSON.parse(fs.readFileSync(DEPLOYED_PATH, "utf8"));
  return {
    meta: d,
    registry: new ethers.Contract(d.registryAddress, d.registryAbi, signerOrProvider),
    escrow: new ethers.Contract(d.escrowAddress, d.escrowAbi, signerOrProvider),
  };
}

async function getAdminContracts() {
  const provider = new ethers.JsonRpcProvider(RPC_URL);
  const signer = await provider.getSigner(0);
  return { provider, signer, ...loadContracts(signer) };
}

const app = express();
app.use(express.json());

app.get("/health", async (_req, res) => {
  try {
    const { provider, escrow, meta } = await getAdminContracts();
    const net = await provider.getNetwork();
    const balance = await escrow.poolBalance();
    res.json({
      connected: true,
      chainId: Number(net.chainId),
      registryAddress: meta.registryAddress,
      escrowAddress: meta.escrowAddress,
      poolBalanceEth: ethers.formatEther(balance),
    });
  } catch (e) {
    res.status(503).json({ connected: false, error: e.message });
  }
});

app.post("/teacher/approve", async (req, res) => {
  try {
    const { teacherKey, approved = true } = req.body;
    const { registry } = await getAdminContracts();
    const tx = await registry.setTeacherApproval(teacherKey, Boolean(approved));
    const rc = await tx.wait();
    res.json({ txHash: rc.hash, teacherKey, approved: Boolean(approved) });
  } catch (e) {
    res.status(400).json({ error: e.shortMessage || e.message });
  }
});

app.post("/cert/issue", async (req, res) => {
  try {
    const { certHash, courseKey } = req.body;
    const { registry } = await getAdminContracts();
    const tx = await registry.issueCertificate(certHash, courseKey);
    const rc = await tx.wait();
    res.json({ txHash: rc.hash, certHash, courseKey });
  } catch (e) {
    res.status(400).json({ error: e.shortMessage || e.message });
  }
});

app.post("/cert/revoke", async (req, res) => {
  try {
    const { certHash } = req.body;
    const { registry } = await getAdminContracts();
    const tx = await registry.revokeCertificate(certHash);
    const rc = await tx.wait();
    res.json({ txHash: rc.hash, certHash });
  } catch (e) {
    res.status(400).json({ error: e.shortMessage || e.message });
  }
});

app.get("/cert/verify/:certHash", async (req, res) => {
  try {
    const provider = new ethers.JsonRpcProvider(RPC_URL);
    const { registry } = loadContracts(provider);
    const [valid, exists, revoked, issuedAt, courseKey] = await registry.verifyCertificate(req.params.certHash);
    res.json({
      valid,
      exists,
      revoked,
      issuedAt: Number(issuedAt),
      courseKey,
    });
  } catch (e) {
    res.status(400).json({ error: e.shortMessage || e.message });
  }
});

app.get("/escrow/status", async (_req, res) => {
  try {
    const provider = new ethers.JsonRpcProvider(RPC_URL);
    const { escrow, meta } = loadContracts(provider);
    const [bal, funded, released] = await Promise.all([
      escrow.poolBalance(),
      escrow.totalFunded(),
      escrow.totalReleased(),
    ]);
    res.json({
      escrowAddress: meta.escrowAddress,
      poolBalanceEth: ethers.formatEther(bal),
      totalFundedEth: ethers.formatEther(funded),
      totalReleasedEth: ethers.formatEther(released),
    });
  } catch (e) {
    res.status(503).json({ error: e.shortMessage || e.message });
  }
});

app.post("/escrow/fund", async (req, res) => {
  try {
    const amountEth = String(req.body.amountEth || "0.25");
    const provider = new ethers.JsonRpcProvider(RPC_URL);
    const sponsor = await provider.getSigner(1);
    const { escrow } = loadContracts(sponsor);
    const tx = await escrow.fundPool({ value: ethers.parseEther(amountEth) });
    const rc = await tx.wait();
    const bal = await escrow.poolBalance();
    res.json({
      txHash: rc.hash,
      sponsorAddress: sponsor.address,
      amountEth,
      poolBalanceEth: ethers.formatEther(bal),
    });
  } catch (e) {
    res.status(400).json({ error: e.shortMessage || e.message });
  }
});

app.post("/escrow/release", async (req, res) => {
  try {
    const { studentKey, recipient, amountEth = "0.1" } = req.body;
    const { provider, escrow } = await getAdminContracts();
    const target = recipient || (await provider.getSigner(2)).address;
    const tx = await escrow.releaseScholarship(studentKey, target, ethers.parseEther(String(amountEth)));
    const rc = await tx.wait();
    res.json({
      txHash: rc.hash,
      studentKey,
      recipient: target,
      amountEth: String(amountEth),
    });
  } catch (e) {
    res.status(400).json({ error: e.shortMessage || e.message });
  }
});

app.listen(PORT, HOST, () => {
  console.log(`SignTeach chain bridge listening on http://${HOST}:${PORT}`);
});
