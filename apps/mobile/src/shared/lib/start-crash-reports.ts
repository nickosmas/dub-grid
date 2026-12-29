import { startCrashReports } from "./crash-reports";

// Imported first by the root layout, so an error while the rest of the app
// loads is reported too.
startCrashReports();
