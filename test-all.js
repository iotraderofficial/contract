/**
 * Test Runner - Run all tests with Polygon fork
 * Usage: FORK_POLYGON=true node test-all.js
 */

const { execSync } = require('child_process');

console.log('🚀 Running All Tests with Real Polygon Contracts...\n');
console.log('='.repeat(60));

try {
  // Run unit tests
  console.log('\n📋 Unit Tests (IOTraderPrediction.test.js)');
  console.log('-'.repeat(60));
  execSync('FORK_POLYGON=true npx hardhat test test/IOTraderPrediction.test.js', {
    stdio: 'inherit',
    cwd: process.cwd()
  });

  // Run Polygon integration tests
  console.log('\n\n📋 Polygon Integration Tests (polygon.integration.test.js)');
  console.log('-'.repeat(60));
  execSync('FORK_POLYGON=true npx hardhat test test/polygon.integration.test.js', {
    stdio: 'inherit',
    cwd: process.cwd()
  });

  console.log('\n' + '='.repeat(60));
  console.log('✅ All tests completed!');
  
} catch (error) {
  console.error('\n❌ Some tests failed');
  process.exit(1);
}

