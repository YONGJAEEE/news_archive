const hre = require('hardhat');
const fs = require('node:fs');
async function main(){
 // Some local JSON-RPC nodes cap a transaction at 16,777,216 gas.
 // The contract needs far less than this, so avoid Hardhat's 30M default.
 const c = await (await hre.ethers.getContractFactory('ArticleVault')).deploy({gasLimit: 8_000_000}); await c.waitForDeployment();
 const artifact = await hre.artifacts.readArtifact('ArticleVault');
 fs.writeFileSync('../deployment.json', JSON.stringify({address:await c.getAddress(),chainId:31337,abi:artifact.abi},null,2));
 console.log('배포 완료:',await c.getAddress());
}
main().catch(e=>{console.error(e);process.exitCode=1});
