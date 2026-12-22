import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

export function patchAndroidManifest(xml) {
  let out = xml;

  // Ensure hardware acceleration on <application> for smooth 3D WebGL rendering
  if (!/android:hardwareAccelerated=/.test(out)) {
    out = out.replace(
      /<application\b/,
      '<application\n        android:hardwareAccelerated="true"'
    );
  }

  // Force landscape orientation on MainActivity (supports both landscape directions)
  out = out.replace(
    /<activity\b([\s\S]*?)>/,
    (fullMatch, attrs) => {
      if (!/android:name="\.MainActivity"/.test(attrs)) {
        return fullMatch;
      }
      if (/android:screenOrientation="[^"]*"/.test(attrs)) {
        return fullMatch.replace(
          /android:screenOrientation="[^"]*"/,
          'android:screenOrientation="sensorLandscape"'
        );
      }
      return `<activity\n            android:screenOrientation="sensorLandscape"${attrs}>`;
    }
  );

  // If MainActivity wasn't the first <activity>, target it explicitly
  if (!/android:screenOrientation="sensorLandscape"/.test(out)) {
    out = out.replace(
      /<activity\b([^>]*android:name="\.MainActivity"[^>]*)>/,
      (fullMatch, attrs) => {
        if (/android:screenOrientation="[^"]*"/.test(attrs)) {
          return fullMatch.replace(
            /android:screenOrientation="[^"]*"/,
            'android:screenOrientation="sensorLandscape"'
          );
        }
        return `<activity\n            android:screenOrientation="sensorLandscape"${attrs}>`;
      }
    );
  }

  return out;
}

export function patchStylesXml(xml) {
  let out = xml;

  const noActionBarItems = [
    '        <item name="android:windowFullscreen">true</item>',
    '        <item name="android:windowContentOverlay">@null</item>',
    '        <item name="android:windowBackground">@android:color/black</item>',
    '        <item name="android:statusBarColor">@android:color/transparent</item>',
    '        <item name="android:navigationBarColor">@android:color/transparent</item>',
  ];

  const launchItems = [
    '        <item name="android:windowFullscreen">true</item>',
    '        <item name="android:windowContentOverlay">@null</item>',
    '        <item name="android:statusBarColor">@android:color/transparent</item>',
    '        <item name="android:navigationBarColor">@android:color/transparent</item>',
  ];

  const injectItems = (styleName, items) => {
    const pattern = new RegExp(`(<style\\s+name="${styleName}"[^>]*>)([\\s\\S]*?)(\\s*<\\/style>)`);
    out = out.replace(pattern, (full, open, body, close) => {
      const missing = items.filter((item) => {
        const nameMatch = item.match(/name="([^"]+)"/);
        return nameMatch && !body.includes(`name="${nameMatch[1]}"`);
      });
      if (missing.length === 0) {
        return full;
      }
      return `${open}${body}\n${missing.join('\n')}${close}`;
    });
  };

  injectItems('AppTheme\\.NoActionBar', noActionBarItems);
  injectItems('AppTheme\\.NoActionBarLaunch', launchItems);

  return out;
}

export function buildImmersiveMainActivity(packageName = 'com.modern.tacticalops') {
  return `package ${packageName};

import android.os.Build;
import android.os.Bundle;
import android.view.View;
import android.view.Window;
import android.view.WindowManager;
import androidx.activity.EdgeToEdge;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        EdgeToEdge.enable(this);

        Window window = getWindow();
        if (window != null) {
            window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
            WindowCompat.setDecorFitsSystemWindows(window, false);

            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
                WindowManager.LayoutParams attrs = window.getAttributes();
                attrs.layoutInDisplayCutoutMode =
                    WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES;
                window.setAttributes(attrs);
            }
        }

        hideSystemBars();
    }

    @Override
    public void onResume() {
        super.onResume();
        hideSystemBars();
    }

    @Override
    public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        if (hasFocus) {
            hideSystemBars();
        }
    }

    @SuppressWarnings("deprecation")
    private void hideSystemBars() {
        Window window = getWindow();
        if (window == null) {
            return;
        }

        View decorView = window.getDecorView();
        WindowInsetsControllerCompat controller =
            WindowCompat.getInsetsController(window, decorView);
        if (controller != null) {
            controller.setSystemBarsBehavior(
                WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
            );
            controller.hide(WindowInsetsCompat.Type.systemBars());
        }

        decorView.setSystemUiVisibility(
            View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY
                | View.SYSTEM_UI_FLAG_LAYOUT_STABLE
                | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION
                | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN
                | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
                | View.SYSTEM_UI_FLAG_FULLSCREEN
        );
    }
}
`;
}

function findMainActivityFile(javaRoot) {
  if (!fs.existsSync(javaRoot)) return null;
  for (const entry of fs.readdirSync(javaRoot, { withFileTypes: true })) {
    const full = path.join(javaRoot, entry.name);
    if (entry.isDirectory()) {
      const found = findMainActivityFile(full);
      if (found) return found;
    } else if (entry.isFile() && entry.name === 'MainActivity.java') {
      return full;
    }
  }
  return null;
}

export function applyAndroidFullscreenConfig(androidDir = path.resolve(process.cwd(), 'android')) {
  const manifestPath = path.join(androidDir, 'app/src/main/AndroidManifest.xml');
  if (!fs.existsSync(manifestPath)) {
    throw new Error(`AndroidManifest.xml not found at ${manifestPath}`);
  }
  const manifest = fs.readFileSync(manifestPath, 'utf8');
  fs.writeFileSync(manifestPath, patchAndroidManifest(manifest), 'utf8');

  const stylesPath = path.join(androidDir, 'app/src/main/res/values/styles.xml');
  if (fs.existsSync(stylesPath)) {
    const styles = fs.readFileSync(stylesPath, 'utf8');
    fs.writeFileSync(stylesPath, patchStylesXml(styles), 'utf8');
  }

  const javaRoot = path.join(androidDir, 'app/src/main/java');
  const mainActivityPath = findMainActivityFile(javaRoot);
  if (!mainActivityPath) {
    throw new Error(`MainActivity.java not found under ${javaRoot}`);
  }
  const existingMain = fs.readFileSync(mainActivityPath, 'utf8');
  const pkgMatch = existingMain.match(/package\s+([a-zA-Z0-9_.]+)\s*;/);
  const packageName = pkgMatch ? pkgMatch[1] : 'com.modern.tacticalops';
  fs.writeFileSync(mainActivityPath, buildImmersiveMainActivity(packageName), 'utf8');

  return { manifestPath, stylesPath, mainActivityPath, packageName };
}

const isDirectRun =
  process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;

if (isDirectRun) {
  const result = applyAndroidFullscreenConfig();
  console.log('Configured Android Immersive Fullscreen & Landscape:', result);
}
