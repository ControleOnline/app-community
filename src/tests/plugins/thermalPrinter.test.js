const {describe, expect, it} = global;

const fs = require('fs');
const os = require('os');
const path = require('path');

const withThermalPrinter = require('../../../withThermalPrinter');

const root = path.resolve(__dirname, '../../..');
const TEMPLATES = 'plugins/thermal-printer/templates';
const read = file => fs.readFileSync(path.join(root, file), 'utf8');

const {ensureFeature, ensurePermission, patchMainApplication} =
  withThermalPrinter.__private__;

describe('withThermalPrinter helpers (app-community#2164)', () => {
  it('adds each permission once, limiting the legacy Bluetooth ones to Android 11', () => {
    const manifest = {manifest: {}};

    ensurePermission(manifest, {
      name: 'android.permission.BLUETOOTH',
      maxSdkVersion: '30',
    });
    ensurePermission(manifest, {
      name: 'android.permission.BLUETOOTH',
      maxSdkVersion: '30',
    });
    ensurePermission(manifest, {name: 'android.permission.BLUETOOTH_CONNECT'});

    expect(manifest.manifest['uses-permission']).toEqual([
      {
        $: {
          'android:name': 'android.permission.BLUETOOTH',
          'android:maxSdkVersion': '30',
        },
      },
      {$: {'android:name': 'android.permission.BLUETOOTH_CONNECT'}},
    ]);
  });

  it('declares USB host and Bluetooth as optional so the app still installs without them', () => {
    const manifest = {manifest: {}};

    ensureFeature(manifest, {name: 'android.hardware.usb.host', required: 'false'});
    ensureFeature(manifest, {name: 'android.hardware.usb.host', required: 'false'});

    expect(manifest.manifest['uses-feature']).toEqual([
      {$: {'android:name': 'android.hardware.usb.host', 'android:required': 'false'}},
    ]);
  });

  it('registers the package in MainApplication once', () => {
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'thermal-printer-'));
    const file = path.join(directory, 'MainApplication.kt');
    fs.writeFileSync(
      file,
      'package com.example.app\n\nclass MainApplication {\n  val list = PackageList(this).packages.apply {\n    // add\n  }\n}\n',
    );

    patchMainApplication(file, 'com.example.app');
    patchMainApplication(file, 'com.example.app');

    const contents = fs.readFileSync(file, 'utf8');
    expect(contents.match(/import com\.example\.app\.thermalprinter\.ThermalPrinterPackage/g)).toHaveLength(1);
    expect(contents.match(/add\(ThermalPrinterPackage\(\)\)/g)).toHaveLength(1);
  });

  it('is registered in the app config as a native-only plugin', () => {
    expect(JSON.parse(read('app.json')).expo.plugins).toContain('./withThermalPrinter');
    expect(read('app.config.js')).toContain("'./withThermalPrinter'");
  });
});

describe('thermal printer native templates', () => {
  const module_ = read(`${TEMPLATES}/ThermalPrinterModule.kt.template`);
  const connections = read(`${TEMPLATES}/ThermalPrinterConnections.kt.template`);
  const pkg = read(`${TEMPLATES}/ThermalPrinterPackage.kt.template`);
  const hub = read(`${TEMPLATES}/ThermalPrinterHub.kt.template`);
  const service = read('plugins/background-runtime/templates/BackgroundRuntimeService.kt.template');

  it('exposes the ThermalPrinter module the JS service calls', () => {
    expect(module_).toContain('override fun getName(): String = "ThermalPrinter"');
    ['listBluetoothDevices', 'listUsbDevices', 'requestUsbPermission', 'fun write', 'fun query', 'fun disconnect'].forEach(
      name => expect(module_).toContain(name),
    );
    expect(pkg).toContain('ThermalPrinterModule(reactContext)');
  });

  it('uses the SPP profile for Bluetooth and the printer class for USB', () => {
    expect(connections).toContain('00001101-0000-1000-8000-00805F9B34FB');
    expect(connections).toContain('UsbConstants.USB_CLASS_PRINTER');
  });

  it('does not need BLUETOOTH_SCAN and never blocks the queue on a silent printer', () => {
    expect(connections).toContain('catch (ignored: SecurityException)');
    expect(connections).toContain('CONNECT_TIMEOUT_MS');
    expect(connections).toContain('createInsecureRfcommSocketToServiceRecord');
  });

  it('retries a busy or dead link before failing the job', () => {
    expect(hub).toContain('for (attempt in 0 until ATTEMPTS)');
    expect(hub).toContain('Thread.sleep(RETRY_DELAY_MS * attempt)');
  });

  it('closes the link after every job, since screen and service run in different processes (app-community#2328)', () => {
    expect(hub).toContain('internal object ThermalPrinterHub');
    expect(hub).toMatch(/finally \{\s*connection\.close\(\)/);
    expect(hub).not.toContain('ConcurrentHashMap<String, PrinterConnection>');
    expect(hub).toContain('Thread.sleep(drainMs(transport, data.size))');
    expect(module_).toContain('ThermalPrinterHub.write(reactContext, transport, address, data)');
    expect(module_).toContain('ThermalPrinterHub.withConnection(reactContext');
    expect(module_).not.toContain('ConcurrentHashMap<String, PrinterConnection>');
    expect(fs.readFileSync(path.join(root, 'withThermalPrinter.js'), 'utf8')).toContain("'ThermalPrinterHub.kt'");
  });

  it('keeps the Bluetooth link open until the whole job reached the printer, and never resends a started job (app-community#2344)', () => {
    expect(hub).toContain('BLUETOOTH_DRAIN_BYTES_PER_MS');
    expect(hub).toMatch(/minOf\(BLUETOOTH_DRAIN_MAX_MS, BLUETOOTH_DRAIN_BASE_MS \+ size \/ BLUETOOTH_DRAIN_BYTES_PER_MS\)/);
    // Only opening the link is retried; the action runs once.
    expect(hub).toMatch(/openConnection\(context, transport, address\)\s*\} catch \(error: IOException\) \{\s*last = error\s*continue\s*\}/);
    expect(hub).toMatch(/try \{\s*return action\(connection\)\s*\} catch \(error: IOException\) \{\s*throw JobInterruptedException\(error\)\s*\} finally/);
  });

  it('sends Bluetooth fast by default, with the pacing of the printer settings (app-community#2382)', () => {
    expect(connections).toContain('internal const val DEFAULT_CHUNK_BYTES = 1024');
    expect(connections).toContain('internal const val DEFAULT_CHUNK_PAUSE_MS = 4L');
    expect(connections).toContain('minOf(pacing.chunkBytes, data.size - offset)');
    expect(connections).toContain('Thread.sleep(pacing.pauseMs)');
    expect(module_).toContain('fun setPacing(transport: String, address: String, chunkBytes: Int, pauseMs: Int, promise: Promise)');
    expect(hub).toContain('File(context.filesDir, "printer-pacing-"');
    expect(hub).toContain('BluetoothPrinterConnection(adapter, address, pacingOf(context, transport, address))');
  });

  it('closes, never reprints, a job that failed half-way (app-community#2347)', () => {
    expect(hub).toContain('internal class JobInterruptedException(cause: IOException) : IOException(');
    expect(service).toContain('import __PACKAGE__.thermalprinter.JobInterruptedException');
    expect(service).toMatch(/\}\.getOrElse \{ error ->[\s\S]{0,240}error is JobInterruptedException/);
  });

  it('the background service prints on Bluetooth/USB printers, app open or closed (app-community#2328)', () => {
    expect(service).toContain('import __PACKAGE__.thermalprinter.ThermalPrinterHub');
    expect(service).toContain('if (printer.isAttached())');
    expect(service).toContain('ThermalPrinterHub.write(this@BackgroundRuntimeService, printer.transport, printer.address, bytes)');
    expect(service).toMatch(/attached && address\.isEmpty\(\)/);
    expect(read('plugins/background-runtime/templates/BackgroundRuntimeModule.kt.template')).toContain('"attachedPrinters" to true');
  });

  it('the background service decodes the double base64 of raw jobs (ui-common#349)', () => {
    expect(service).toContain('decodeRawJob(Base64.decode(compactPayload, Base64.DEFAULT))');
    expect(service).toContain('first == 0x1b || first == 0x1c || first == 0x1d || first == 0x10');
  });

  it('keeps the package placeholder so each app flavor gets its own package', () => {
    [module_, connections, pkg, hub].forEach(source =>
      expect(source).toContain('package __PACKAGE__.thermalprinter'),
    );
  });
});
