package expo.modules.steplog

import android.content.Context
import android.hardware.Sensor
import android.hardware.SensorManager
import android.os.Build
import com.google.android.gms.common.ConnectionResult
import com.google.android.gms.common.GoogleApiAvailability
import com.google.android.gms.fitness.FitnessLocal
import com.google.android.gms.fitness.LocalRecordingClient
import com.google.android.gms.fitness.data.LocalDataType
import com.google.android.gms.fitness.data.LocalField
import com.google.android.gms.fitness.request.LocalDataReadRequest
import com.google.android.gms.tasks.Task
import com.google.android.gms.tasks.Tasks
import expo.modules.kotlin.Promise
import expo.modules.kotlin.exception.CodedException
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.util.concurrent.TimeUnit

// 걸음·거리를 휴대폰 안에서만 센다(구글 Recording API, 최근 10일치). 구독해 두면 앱이 꺼져 있어도 구글 플레이 서비스가 센다.
// '신체 활동' 권한은 JS에서 받는다. 권한이 없어도 read는 실패하지 않고 빈 목록을 준다(12-25 갤럭시 안드로이드 16에서 확인).
class StepLogModule : Module() {
  private val context: Context
    get() = appContext.reactContext ?: throw Exceptions.ReactContextLost()

  private val types = listOf(LocalDataType.TYPE_STEP_COUNT_DELTA, LocalDataType.TYPE_DISTANCE_DELTA)

  override fun definition() = ModuleDefinition {
    Name("StepLog")

    Function("isAvailable") {
      Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q &&
        (context.getSystemService(Context.SENSOR_SERVICE) as SensorManager).getDefaultSensor(Sensor.TYPE_STEP_COUNTER) != null &&
        GoogleApiAvailability.getInstance()
          .isGooglePlayServicesAvailable(context, LocalRecordingClient.LOCAL_RECORDING_CLIENT_MIN_VERSION_CODE) == ConnectionResult.SUCCESS
    }

    AsyncFunction("start") { promise: Promise ->
      settle(promise, { client -> Tasks.whenAll(types.map { client.subscribe(it) }) }) { null }
    }

    AsyncFunction("stop") { promise: Promise ->
      settle(promise, { client -> Tasks.whenAll(types.map { client.unsubscribe(it) }) }) { null }
    }

    // 시각은 ms. 걸음이나 거리가 있는 1분만 돌려준다.
    AsyncFunction("read") { from: Double, to: Double, promise: Promise ->
      settle(promise, { client ->
        client.readData(
          LocalDataReadRequest.Builder()
            .apply { types.forEach { aggregate(it) } }
            .bucketByTime(1, TimeUnit.MINUTES)
            .setTimeRange(from.toLong(), to.toLong(), TimeUnit.MILLISECONDS)
            .build()
        )
      }) { response ->
        // 같은 1분이라도 걸음 칸과 거리 칸이 따로 온다(12-25 갤럭시에서 확인). 시작 시각으로 합친다.
        response.buckets.groupBy { it.getStartTime(TimeUnit.MILLISECONDS) }.mapNotNull { (start, buckets) ->
          val points = buckets.flatMap { it.dataSets }.flatMap { it.dataPoints }
          val steps = points.filter { it.dataType == LocalDataType.TYPE_STEP_COUNT_DELTA }.sumOf { it.getValue(LocalField.FIELD_STEPS).asInt() }
          val meters = points.filter { it.dataType == LocalDataType.TYPE_DISTANCE_DELTA }.sumOf { it.getValue(LocalField.FIELD_DISTANCE).asFloat().toDouble() }
          if (steps == 0 && meters == 0.0) return@mapNotNull null
          mapOf(
            "start" to start.toDouble(),
            "minutes" to (buckets.first().getEndTime(TimeUnit.MILLISECONDS) - start) / 60_000.0,
            "steps" to steps,
            "meters" to meters,
          )
        }
      }
    }
  }

  private fun <T> settle(promise: Promise, call: (LocalRecordingClient) -> Task<T>, result: (T) -> Any?) {
    val fail = { error: Exception -> promise.reject(CodedException("ERR_STEP_LOG", error.message, error)) }
    try {
      call(FitnessLocal.getLocalRecordingClient(context))
        .addOnSuccessListener { value -> try { promise.resolve(result(value)) } catch (error: Exception) { fail(error) } }
        .addOnFailureListener { fail(it) }
    } catch (error: Exception) {
      fail(error)
    }
  }
}
