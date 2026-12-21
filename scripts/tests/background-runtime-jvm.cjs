#!/usr/bin/env node
/*
 * Compiles plugins/background-runtime/templates/BackgroundRuntimePhoneId.kt.template
 * with plugins/background-runtime/tests/RuntimePhoneIdTest.kt and runs it on the JVM
 * (app-community#2129). Needs a JDK (JAVA_HOME) and KOTLINC pointing to kotlinc;
 * skips with a message when they are missing.
 */
const {execFileSync} = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const root = path.resolve(__dirname, '..', '..');
const kotlinc = process.env.KOTLINC || 'kotlinc';
const javaHome = process.env.JAVA_HOME || '';
const java = javaHome ? path.join(javaHome, 'bin', 'java') : 'java';

const work = fs.mkdtempSync(path.join(os.tmpdir(), 'bg-runtime-jvm-'));
const source = path.join(work, 'RuntimePhoneId.kt');
fs.writeFileSync(
  source,
  fs
    .readFileSync(path.join(root, 'plugins/background-runtime/templates/BackgroundRuntimePhoneId.kt.template'), 'utf8')
    .replace(/__PACKAGE__\.background/g, 'test.background'),
);
const jar = path.join(work, 'test.jar');

try {
  execFileSync(kotlinc, [source, path.join(root, 'plugins/background-runtime/tests/RuntimePhoneIdTest.kt'), '-include-runtime', '-d', jar], {stdio: 'inherit'});
} catch (error) {
  if (error.code === 'ENOENT') {
    console.log('kotlinc not found: set KOTLINC to run the JVM check.');
    process.exit(0);
  }
  throw error;
}
execFileSync(java, ['-cp', jar, 'test.background.RuntimePhoneIdTestKt'], {stdio: 'inherit'});
