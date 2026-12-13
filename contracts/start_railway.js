const { spawn, execSync } = require("child_process");
const http = require("http");

function waitForRpc(url, timeoutMs = 30000) {
  const start = Date.now();
  return new Promise((resolve, reject) => {
    function ping() {
      const req = http.request(url, { method: "POST", headers: { "Content-Type": "application/json" } }, (res) => {
        res.resume();
        resolve();
      });
      req.on("error", () => {
        if (Date.now() - start > timeoutMs) reject(new Error("Hardhat RPC timeout"));
        else setTimeout(ping, 500);
      });
      req.end(JSON.stringify({ jsonrpc: "2.0", id: 1, method: "eth_chainId", params: [] }));
    }
    ping();
  });
}

async function main() {
  const node = spawn("npx", ["hardhat", "node", "--hostname", "127.0.0.1", "--port", "8545"], {
    stdio: "inherit",
    shell: process.platform === "win32",
  });
  node.on("exit", (code) => {
    console.error("Hardhat node exited with code", code);
    process.exit(code || 1);
  });

  await waitForRpc("http://127.0.0.1:8545");
  execSync("npx hardhat run scripts/deploy.js --network localhost", { stdio: "inherit" });
  require("./bridge");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
