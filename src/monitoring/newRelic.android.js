// New Relic mobile agent of the Android apps (ControleOnline/ui-ppc#196): crashes, JS errors, ANR/exit
// reasons, memory and interaction traces. The token comes from the build (deploy.yml); empty: disabled.
import NewRelic from 'newrelic-react-native-agent';
import packageJson from '@package';

const token = String(process.env.EXPO_PUBLIC_NEW_RELIC_MOBILE_APP_TOKEN || '').trim();

if (token) {
  NewRelic.startAgent(token, {
    analyticsEventEnabled: true,
    crashReportingEnabled: true,
    nativeCrashReportingEnabled: true,
    jsErrorReportingEnabled: true,
    interactionTracingEnabled: true,
    networkRequestEnabled: true,
    networkErrorRequestEnabled: true,
    offlineStorageEnabled: true,
    // Off: response bodies carry customer data, console capture serializes every call, and
    // distributed tracing adds headers to the API requests.
    httpResponseBodyCaptureEnabled: false,
    consoleCaptureEnabled: false,
    distributedTracingEnabled: false,
    loggingEnabled: false,
  });
  NewRelic.setJSAppVersion(String(packageJson?.version || packageJson?.default?.version || ''));
}

export default NewRelic;
