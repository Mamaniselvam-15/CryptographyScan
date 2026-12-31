import { ethers, network } from "hardhat";
import fs from "node:fs";
import path from "node:path";

async function main() {
  const [deployer] = await ethers.getSigners();
  if (!deployer) throw new Error("No deployer account. Set DEPLOYER_PRIVATE_KEY in packages/contracts/.env");
  const admin = process.env.ADMIN_WALLET_ADDRESS || deployer.address;
  if (!ethers.isAddress(admin)) throw new Error("ADMIN_WALLET_ADDRESS is not a valid address");

  const contract = await (await ethers.getContractFactory("ProductRegistry")).deploy(admin);
  const tx = contract.deploymentTransaction()!;
  await tx.wait(network.name === "sepolia" ? 3 : 1);
  const info = { network: network.name, address: await contract.getAddress(), admin, deployTx: tx.hash };

  const dir = path.resolve(__dirname, "../deployments");
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, `${network.name}.json`), JSON.stringify(info, null, 2) + "\n");

  console.log(info);
  console.log(`\nSet CONTRACT_ADDRESS=${info.address} in apps/api/.env`);
  if (network.name === "sepolia") console.log(`https://sepolia.etherscan.io/address/${info.address}`);
  else console.log("LOCAL Hardhat deployment. This is not a Sepolia contract.");
}
main().catch((e) => { console.error(e.message ?? e); process.exitCode = 1; });
