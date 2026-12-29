const { withAppBuildGradle, withXcodeProject } = require("expo/config-plugins");
const { withSentry } = require("@sentry/react-native/expo");

// Sentry's build steps upload the files that turn a crash into readable code, and
// fail the build without a token. Here they run only when the build has
// SENTRY_AUTH_TOKEN, so a build without one still works.

const IOS_OFF = "export SENTRY_DISABLE_AUTO_UPLOAD=true";
const IOS_CONDITIONAL = `[ -n \\"$SENTRY_AUTH_TOKEN\\" ] || ${IOS_OFF}`;
const ANDROID_OFF = "shouldSentryAutoUploadGeneral = { -> return false }";
const ANDROID_CONDITIONAL =
  'shouldSentryAutoUploadGeneral = { -> return (System.getenv("SENTRY_AUTH_TOKEN") ?: "") != "" }';

function withConditionalIosUpload(config) {
  return withXcodeProject(config, (projectConfig) => {
    const phases = projectConfig.modResults.hash.project.objects.PBXShellScriptBuildPhase ?? {};
    let changed = 0;
    for (const phase of Object.values(phases)) {
      if (typeof phase.shellScript !== "string" || !phase.shellScript.includes(IOS_OFF)) continue;
      if (!phase.shellScript.includes(IOS_CONDITIONAL)) {
        phase.shellScript = phase.shellScript.replace(IOS_OFF, IOS_CONDITIONAL);
      }
      changed += 1;
    }
    if (changed !== 2) {
      throw new Error(`with-crash-reporting: expected 2 Sentry build phases, found ${changed}`);
    }
    return projectConfig;
  });
}

function withConditionalAndroidUpload(config) {
  return withAppBuildGradle(config, (gradleConfig) => {
    const { contents } = gradleConfig.modResults;
    if (contents.includes(ANDROID_CONDITIONAL)) return gradleConfig;
    if (!contents.includes(ANDROID_OFF)) {
      throw new Error("with-crash-reporting: Sentry's upload setting is missing from build.gradle");
    }
    gradleConfig.modResults.contents = contents.replace(ANDROID_OFF, ANDROID_CONDITIONAL);
    return gradleConfig;
  });
}

module.exports = function withCrashReporting(config) {
  // Mods run last added first, so these are added before Sentry's own.
  return withSentry(withConditionalAndroidUpload(withConditionalIosUpload(config)), {
    disableAutoUpload: true,
  });
};
