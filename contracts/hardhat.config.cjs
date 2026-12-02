require('@nomicfoundation/hardhat-ethers');
const { subtask } = require('hardhat/config');
const { TASK_COMPILE_SOLIDITY_GET_SOLC_BUILD } = require('hardhat/builtin-tasks/task-names');
subtask(TASK_COMPILE_SOLIDITY_GET_SOLC_BUILD).setAction(async () => ({compilerPath:require.resolve('solc/soljson.js'),isSolcJs:true,version:'0.8.28',longVersion:'0.8.28'}));
module.exports = {solidity:'0.8.28',networks:{localhost:{url:'http://127.0.0.1:8545'}}};
