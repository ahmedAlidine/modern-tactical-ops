import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildImmersiveMainActivity,
  patchAndroidManifest,
  patchStylesXml,
} from './configure-android-fullscreen.mjs';

const SAMPLE_MANIFEST = `<?xml version="1.0" encoding="utf-8"?>
<manifest xmlns:android="http://schemas.android.com/apk/res/android">
    <application
        android:allowBackup="true"
        android:icon="@mipmap/ic_launcher"
        android:label="@string/app_name"
        android:theme="@style/AppTheme">
        <activity
            android:configChanges="orientation|keyboardHidden|keyboard|screenSize"
            android:name=".MainActivity"
            android:label="@string/title_activity_main"
            android:theme="@style/AppTheme.NoActionBarLaunch"
            android:launchMode="singleTask"
            android:exported="true">
        </activity>
    </application>
</manifest>`;

const SAMPLE_STYLES = `<?xml version="1.0" encoding="utf-8"?>
<resources>
    <style name="AppTheme.NoActionBar" parent="Theme.AppCompat.DayNight.NoActionBar">
        <item name="windowActionBar">false</item>
        <item name="windowNoTitle">true</item>
        <item name="android:background">@null</item>
    </style>
    <style name="AppTheme.NoActionBarLaunch" parent="Theme.SplashScreen">
        <item name="android:background">@drawable/splash</item>
    </style>
</resources>`;

test('patchAndroidManifest enforces sensorLandscape and hardware acceleration idempotently', () => {
  const once = patchAndroidManifest(SAMPLE_MANIFEST);
  const twice = patchAndroidManifest(once);

  assert.match(once, /android:screenOrientation="sensorLandscape"/);
  assert.match(once, /android:hardwareAccelerated="true"/);
  assert.equal(twice, once);
  assert.equal((once.match(/android:screenOrientation=/g) || []).length, 1);
});

test('patchStylesXml adds fullscreen and transparent bar items idempotently', () => {
  const once = patchStylesXml(SAMPLE_STYLES);
  const twice = patchStylesXml(once);

  assert.equal((once.match(/name="android:windowFullscreen">true</g) || []).length, 2);
  assert.match(once, /name="android:navigationBarColor">@android:color\/transparent</);
  assert.match(once, /name="android:statusBarColor">@android:color\/transparent</);
  assert.equal(twice, once);
});

test('buildImmersiveMainActivity generates sticky fullscreen with cutout support', () => {
  const java = buildImmersiveMainActivity('com.modern.tacticalops');

  assert.match(java, /^package com\.modern\.tacticalops;/);
  assert.match(java, /BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE/);
  assert.match(java, /WindowInsetsCompat\.Type\.systemBars\(\)/);
  assert.match(java, /LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES/);
  assert.match(java, /SYSTEM_UI_FLAG_IMMERSIVE_STICKY/);
  assert.match(java, /FLAG_KEEP_SCREEN_ON/);
  assert.match(java, /public void onWindowFocusChanged\(boolean hasFocus\)/);
  assert.match(java, /public void onResume\(\)/);
});
