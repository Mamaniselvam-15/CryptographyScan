import { expect } from "chai";
import { ethers } from "hardhat";
import { loadFixture } from "@nomicfoundation/hardhat-toolbox/network-helpers";

const id = (s: string) => ethers.id(s);
const ZERO = ethers.ZeroHash;

async function fixture() {
  const [admin, maker, other, stranger] = await ethers.getSigners();
  const c = await (await ethers.getContractFactory("ProductRegistry")).deploy(admin.address);
  await c.authorizeManufacturer(maker.address);
  await c.authorizeManufacturer(other.address);
  return { c, admin, maker, other, stranger };
}

describe("ProductRegistry", () => {
  it("only the admin authorizes or removes manufacturers", async () => {
    const { c, maker, stranger } = await loadFixture(fixture);
    await expect(c.connect(stranger).authorizeManufacturer(stranger.address)).to.be.revertedWithCustomError(c, "AccessControlUnauthorizedAccount");
    await expect(c.connect(maker).removeManufacturer(maker.address)).to.be.revertedWithCustomError(c, "AccessControlUnauthorizedAccount");
    await expect(c.authorizeManufacturer(ethers.ZeroAddress)).to.be.revertedWithCustomError(c, "ZeroValue");
    await expect(c.removeManufacturer(maker.address)).to.emit(c, "ManufacturerRemoved");
    await expect(c.connect(maker).registerProduct(id("u"), id("h"))).to.be.revertedWithCustomError(c, "AccessControlUnauthorizedAccount");
  });

  it("registers, reads and verifies a unit", async () => {
    const { c, maker } = await loadFixture(fixture);
    await expect(c.connect(maker).registerProduct(id("u"), id("h"))).to.emit(c, "ProductRegistered");
    const r = await c.getProduct(id("u"));
    expect(r.manufacturer).to.equal(maker.address);
    expect(r.registeredAt).to.be.greaterThan(0n);
    expect(await c.isRegistered(id("u"))).to.equal(true);
    expect(await c.verifyProduct(id("u"), id("h"))).to.equal(true);
    expect(await c.verifyProduct(id("u"), id("changed"))).to.equal(false);
  });

  it("rejects unauthorized, duplicate and zero registrations", async () => {
    const { c, maker, other, stranger } = await loadFixture(fixture);
    await expect(c.connect(stranger).registerProduct(id("u"), id("h"))).to.be.revertedWithCustomError(c, "AccessControlUnauthorizedAccount");
    await c.connect(maker).registerProduct(id("u"), id("h"));
    await expect(c.connect(other).registerProduct(id("u"), id("x"))).to.be.revertedWithCustomError(c, "AlreadyRegistered");
    await expect(c.connect(maker).registerProduct(ZERO, id("h"))).to.be.revertedWithCustomError(c, "ZeroValue");
    await expect(c.connect(maker).registerProduct(id("v"), ZERO)).to.be.revertedWithCustomError(c, "ZeroValue");
  });

  it("registers batches atomically", async () => {
    const { c, maker } = await loadFixture(fixture);
    await expect(c.connect(maker).registerProducts([], [])).to.be.revertedWithCustomError(c, "BadBatch");
    await expect(c.connect(maker).registerProducts([id("a")], [])).to.be.revertedWithCustomError(c, "BadBatch");
    await expect(c.connect(maker).registerProducts([id("a"), id("a")], [id("1"), id("2")])).to.be.revertedWithCustomError(c, "AlreadyRegistered");
    expect(await c.isRegistered(id("a"))).to.equal(false);
    const ids = Array.from({ length: 50 }, (_, i) => id(`unit${i}`));
    await c.connect(maker).registerProducts(ids, ids);
    expect(await c.isRegistered(ids[49]!)).to.equal(true);
  });

  it("lets only the owner or the admin revoke, once", async () => {
    const { c, maker, other, stranger } = await loadFixture(fixture);
    await c.connect(maker).registerProducts([id("a"), id("b")], [id("1"), id("2")]);
    await expect(c.connect(other).revokeProduct(id("a"))).to.be.revertedWithCustomError(c, "NotAllowed");
    await expect(c.connect(stranger).revokeProduct(id("a"))).to.be.revertedWithCustomError(c, "NotAllowed");
    await expect(c.connect(maker).revokeProduct(id("a"))).to.emit(c, "ProductRevoked");
    expect(await c.isRevoked(id("a"))).to.equal(true);
    expect(await c.verifyProduct(id("a"), id("1"))).to.equal(false);
    await expect(c.revokeProduct(id("a"))).to.be.revertedWithCustomError(c, "AlreadyRevoked");
    await expect(c.revokeProduct(id("b"))).to.emit(c, "ProductRevoked");
    await expect(c.revokeProduct(id("zz"))).to.be.revertedWithCustomError(c, "NotRegistered");
  });
});
