package com.controleonline.healthseed;

import android.app.Activity;
import android.content.pm.PackageManager;
import android.health.connect.HealthConnectException;
import android.health.connect.HealthConnectManager;
import android.health.connect.InsertRecordsResponse;
import android.health.connect.datatypes.ActiveCaloriesBurnedRecord;
import android.health.connect.datatypes.BodyFatRecord;
import android.health.connect.datatypes.HeartRateRecord;
import android.health.connect.datatypes.Metadata;
import android.health.connect.datatypes.OxygenSaturationRecord;
import android.health.connect.datatypes.Record;
import android.health.connect.datatypes.RestingHeartRateRecord;
import android.health.connect.datatypes.SleepSessionRecord;
import android.health.connect.datatypes.StepsRecord;
import android.health.connect.datatypes.TotalCaloriesBurnedRecord;
import android.health.connect.datatypes.WeightRecord;
import android.health.connect.datatypes.units.Energy;
import android.health.connect.datatypes.units.Mass;
import android.health.connect.datatypes.units.Percentage;
import android.os.Bundle;
import android.os.OutcomeReceiver;
import android.util.Log;
import android.widget.TextView;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.List;

/** Asks for the write permissions and inserts the readings; the result goes to logcat (HEALTH_SEED). */
public class SeedActivity extends Activity {
  private static final String[] PERMISSIONS = {
    "WEIGHT", "BODY_FAT", "STEPS", "ACTIVE_CALORIES_BURNED", "TOTAL_CALORIES_BURNED",
    "SLEEP", "HEART_RATE", "RESTING_HEART_RATE", "OXYGEN_SATURATION",
  };
  private TextView view;

  @Override
  protected void onCreate(Bundle state) {
    super.onCreate(state);
    view = new TextView(this);
    setContentView(view);
    String[] names = new String[PERMISSIONS.length];
    boolean granted = true;
    for (int index = 0; index < names.length; index++) {
      names[index] = "android.permission.health.WRITE_" + PERMISSIONS[index];
      granted &= checkSelfPermission(names[index]) == PackageManager.PERMISSION_GRANTED;
    }
    if (granted) seed();
    else requestPermissions(names, 1);
  }

  @Override
  public void onRequestPermissionsResult(int code, String[] names, int[] results) {
    seed();
  }

  private void report(String text) {
    Log.i("HEALTH_SEED", text);
    view.setText(text);
  }

  private static Metadata meta() {
    return new Metadata.Builder().build();
  }

  private void seed() {
    Instant now = Instant.now();
    Instant midnight = LocalDate.now().atStartOfDay(ZoneId.systemDefault()).toInstant();
    Instant from = now.minus(Duration.ofMinutes(40));
    if (from.isBefore(midnight)) from = midnight;
    Instant to = now.minus(Duration.ofMinutes(5));
    Instant asleep = midnight.minus(Duration.ofHours(4));
    Instant awake = asleep.plus(Duration.ofMinutes(400));
    Instant up = asleep.plus(Duration.ofMinutes(420));

    List<Record> records = new ArrayList<>();
    records.add(new StepsRecord.Builder(meta(), from, to, 8123).build());
    records.add(new ActiveCaloriesBurnedRecord.Builder(meta(), from, to, Energy.fromCalories(420_000)).build());
    records.add(new TotalCaloriesBurnedRecord.Builder(meta(), from, to, Energy.fromCalories(1_950_000)).build());
    records.add(new WeightRecord.Builder(meta(), now.minus(Duration.ofDays(2)), Mass.fromGrams(72_900)).build());
    records.add(new WeightRecord.Builder(meta(), to, Mass.fromGrams(72_400)).build());
    records.add(new BodyFatRecord.Builder(meta(), to, Percentage.fromValue(21.5)).build());
    records.add(new RestingHeartRateRecord.Builder(meta(), to, 61).build());
    records.add(new OxygenSaturationRecord.Builder(meta(), to, Percentage.fromValue(97)).build());
    records.add(new HeartRateRecord.Builder(meta(), from, to,
        List.of(new HeartRateRecord.HeartRateSample(78, to.minusSeconds(60)))).build());
    records.add(new SleepSessionRecord.Builder(meta(), asleep, up).setStages(List.of(
        new SleepSessionRecord.Stage(asleep, awake, 4), new SleepSessionRecord.Stage(awake, up, 1))).build());

    getSystemService(HealthConnectManager.class).insertRecords(records, getMainExecutor(),
        new OutcomeReceiver<InsertRecordsResponse, HealthConnectException>() {
          @Override
          public void onResult(InsertRecordsResponse response) {
            report("inserted " + response.getRecords().size());
          }

          @Override
          public void onError(HealthConnectException error) {
            report("error " + error.getErrorCode() + " " + error.getMessage());
          }
        });
  }
}
