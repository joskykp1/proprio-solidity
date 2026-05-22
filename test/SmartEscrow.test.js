const { expect } = require("chai");
const { ethers } = require("hardhat");

describe("SmartEscrow - Full Property Transaction Flow", function () {
  let smartEscrow;
  let registry;
  let arbitrator;
  let buyer;
  let seller;
  let other;

  const requiredDocHash = ethers.ZeroHash;

  beforeEach(async function () {
    [arbitrator, buyer, seller, other] = await ethers.getSigners();

    const AttestationRegistry = await ethers.getContractFactory("AttestationRegistry");
    registry = await AttestationRegistry.deploy(arbitrator.address);
    await registry.waitForDeployment();

    const SmartEscrow = await ethers.getContractFactory("SmartEscrow");
    smartEscrow = await SmartEscrow.deploy(
      arbitrator.address,
      buyer.address,
      seller.address,
      await registry.getAddress(),
      requiredDocHash
    );
    await smartEscrow.waitForDeployment();

    // Verify the document hash (simulates notary / IA validation of ACD)
    const messageHash = ethers.solidityPackedKeccak256(
      ["string", "bytes32"],
      ["PROPRIO_DOC_VERIFY", requiredDocHash]
    );
    const signature = await arbitrator.signMessage(ethers.getBytes(messageHash));

    await registry.connect(arbitrator).verify(requiredDocHash, signature);
  });

  it("Should deploy with correct roles", async function () {
    expect(await smartEscrow.arbitrator()).to.equal(arbitrator.address);
    expect(await smartEscrow.giver()).to.equal(buyer.address);
    expect(await smartEscrow.beneficiary()).to.equal(seller.address);
  });

  it("Should allow buyer to deposit funds", async function () {
    const amount = ethers.parseEther("2.5");

    await expect(smartEscrow.connect(buyer).deposit({ value: amount }))
      .to.emit(smartEscrow, "Deposited")
      .withArgs(buyer.address, amount);

    expect(await smartEscrow.depositAmount()).to.equal(amount);
  });

  it("Should allow seller to confirm receipt after deposit", async function () {
    const amount = ethers.parseEther("1.0");
    await smartEscrow.connect(buyer).deposit({ value: amount });

    await expect(smartEscrow.connect(seller).confirmReceipt())
      .to.emit(smartEscrow, "Confirmed")
      .withArgs(seller.address);

    expect(await smartEscrow.isConfirmed()).to.equal(true);
  });

  it("Should allow arbitrator to release funds only when both conditions are met", async function () {
    const amount = ethers.parseEther("3.0");
    await smartEscrow.connect(buyer).deposit({ value: amount });
    await smartEscrow.connect(seller).confirmReceipt();

    await expect(smartEscrow.connect(arbitrator).release())
      .to.emit(smartEscrow, "Released")
      .withArgs(seller.address, amount);

    expect(await smartEscrow.withdrawn()).to.equal(true);
  });

  it("Should prevent release if document is not verified", async function () {
    const unverifiedHash = ethers.keccak256(ethers.toUtf8Bytes("fake"));

    const SmartEscrow = await ethers.getContractFactory("SmartEscrow");
    const escrow2 = await SmartEscrow.deploy(
      arbitrator.address,
      buyer.address,
      seller.address,
      await registry.getAddress(),
      unverifiedHash
    );
    await escrow2.waitForDeployment();

    const amount = ethers.parseEther("1.0");
    await escrow2.connect(buyer).deposit({ value: amount });
    await escrow2.connect(seller).confirmReceipt();

    await expect(escrow2.connect(arbitrator).release())
      .to.be.revertedWithCustomError(escrow2, "DocNotVerified");
  });

  it("Should allow arbitrator to refund if conditions are not met", async function () {
    const amount = ethers.parseEther("1.5");
    await smartEscrow.connect(buyer).deposit({ value: amount });

    await expect(smartEscrow.connect(arbitrator).refund())
      .to.emit(smartEscrow, "Refunded")
      .withArgs(buyer.address, amount);

    expect(await smartEscrow.withdrawn()).to.equal(true);
  });

  it("Should prevent non-arbitrator from releasing or refunding", async function () {
    const amount = ethers.parseEther("1.0");
    await smartEscrow.connect(buyer).deposit({ value: amount });
    await smartEscrow.connect(seller).confirmReceipt();

    await expect(smartEscrow.connect(other).release())
      .to.be.revertedWithCustomError(smartEscrow, "NotArbitrator");

    await expect(smartEscrow.connect(buyer).refund())
      .to.be.revertedWithCustomError(smartEscrow, "NotArbitrator");
  });

  it("Should prevent double deposit", async function () {
    await smartEscrow.connect(buyer).deposit({ value: ethers.parseEther("1") });

    await expect(
      smartEscrow.connect(buyer).deposit({ value: ethers.parseEther("1") })
    ).to.be.revertedWithCustomError(smartEscrow, "AlreadyDeposited");
  });

  it("Should expose canRelease view correctly", async function () {
    expect(await smartEscrow.canRelease()).to.equal(false);

    await smartEscrow.connect(buyer).deposit({ value: ethers.parseEther("1") });
    expect(await smartEscrow.canRelease()).to.equal(false);

    await smartEscrow.connect(seller).confirmReceipt();
    expect(await smartEscrow.canRelease()).to.equal(true);
  });
});