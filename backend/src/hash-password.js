// Run with: node src/hash-password.js
// Enter the new initial administrator password at the prompt.
const readline = require('node:readline');
const bcrypt = require('bcryptjs');

const prompt = readline.createInterface({
    input: process.stdin,
    output: process.stdout,
    terminal: true
});

prompt.question('Initial admin password: ', async password => {
    if (password.length < 14) {
        console.error('Use at least 14 characters.');
        prompt.close();
        process.exit(1);
    }

    const hash = await bcrypt.hash(password, 12);
    console.log(`\nADMIN_PASSWORD_HASH=${hash}`);
    prompt.close();
});
