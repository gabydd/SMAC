import './style.css'
import shader from "./shader.wgsl?raw"
import { buildRoom } from './room';
import { HEIGHT, SIZE, SUMS, TEMP_MAX_C, TEMP_MIN_C, WIDTH } from './shared';
import { createRobots, SharedState } from './robot';

class Gpu {
  device: GPUDevice;
  constructor(device: GPUDevice) {
    this.device = device;
  }
  makeBuffer(data: GPUAllowSharedBufferSource, usage: number) {
    const buf = this.device.createBuffer({ size: data.byteLength, usage });
    this.device.queue.writeBuffer(buf, 0, data);
    return buf;
  }
}
async function setup() {
  const canvas = document.getElementById("display") as HTMLCanvasElement;
  if (!navigator.gpu) {
    throw Error("WebGPU not supported.");
  }

  let adapter: GPUAdapter;
  try {
    adapter = await navigator.gpu.requestAdapter();
  } catch (error) {
    console.error(error);
  }
  if (!adapter) {
    throw Error("Couldn't request WebGPU adapter.");
  }

  const renderModeForm = document.getElementById("renderMode") as HTMLFormElement;
  const errorDiv = document.getElementById("error") as HTMLDivElement;
  const timeDiv = document.getElementById("time") as HTMLDivElement;
  const sharedDiv = document.getElementById("sharedInfobox") as HTMLDivElement;

  const device = await adapter.requestDevice();
  const ctx = canvas.getContext("webgpu");
  const canvasFormat = navigator.gpu.getPreferredCanvasFormat();
  ctx.configure({ device, format: canvasFormat, alphaMode: "opaque" });

  const gpu = new Gpu(device);
  const room = buildRoom();
  const sharedState = new SharedState(room.mask, sharedDiv);
  const robots = createRobots(sharedState, room.mask);

  const paramsBuffer = device.createBuffer({ size: 16, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
  const maskBuffer = gpu.makeBuffer(room.mask, GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST);
  const temperatureBuffer = gpu.makeBuffer(room.temperature, GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST);
  const robotPositionsBuffer = device.createBuffer({ size: robots.length * 8, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST });
  const sensorValueBuffer = device.createBuffer({ size: robots.length * 4, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC });
  const readSensorBuffer = device.createBuffer({ size: robots.length * 4, usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST });
  const temperatureMapBuffer = gpu.makeBuffer(sharedState.thermalMap.buffer, GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST);
  const confidenceBuffer = gpu.makeBuffer(sharedState.confidence.buffer, GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST);
  const velocityBuffer = gpu.makeBuffer(room.velocity.buffer, GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST);
  const temperatureABuffer = gpu.makeBuffer(room.temperature, GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST);
  const temperatureBBuffer = device.createBuffer({size: temperatureBuffer.size, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST});
  const partialSumsBuffer = device.createBuffer({ size: SUMS * 8 , usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC });
  const readSumsBuffer = device.createBuffer({ size: SUMS * 8 , usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST });
  const robotTempsBuffer = device.createBuffer({ size: robots.length * 4, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST });
  let readingSensors = false;
  let readingSums = false;

  const shaderModule = device.createShaderModule({ code: shader });

  const physicsPipeline = device.createComputePipeline({
    layout: "auto",
    compute: { module: shaderModule, entryPoint: "physics" },
  });

  const physicsBindGroups = [
    device.createBindGroup({
      layout: physicsPipeline.getBindGroupLayout(0),
      entries: [
        { binding: 0, resource: paramsBuffer },
        { binding: 1, resource: maskBuffer },
        { binding: 2, resource: temperatureBuffer },
        { binding: 3, resource: robotPositionsBuffer },
        { binding: 7, resource: velocityBuffer },
        { binding: 8, resource: temperatureABuffer },
        { binding: 9, resource: temperatureBBuffer },
        { binding: 11, resource: robotTempsBuffer },
      ],
    }),
    device.createBindGroup({
      layout: physicsPipeline.getBindGroupLayout(0),
      entries: [
        { binding: 0, resource: paramsBuffer },
        { binding: 1, resource: maskBuffer },
        { binding: 2, resource: temperatureBuffer },
        { binding: 3, resource: robotPositionsBuffer },
        { binding: 7, resource: velocityBuffer },
        { binding: 8, resource: temperatureBBuffer },
        { binding: 9, resource: temperatureABuffer },
        { binding: 11, resource: robotTempsBuffer },
      ],
    }),
  ] as const;

  const sensorPipeline = device.createComputePipeline({
    layout: "auto",
    compute: { module: shaderModule, entryPoint: "sensor" },
  });

  const sensorGroup = device.createBindGroup({
    layout: sensorPipeline.getBindGroupLayout(0),
    entries: [
      { binding: 0, resource: paramsBuffer },
      { binding: 2, resource: temperatureBuffer },
      { binding: 3, resource: robotPositionsBuffer },
      { binding: 4, resource: sensorValueBuffer },
    ],
  });

  const partialSumsPipeline = device.createComputePipeline({
    layout: "auto",
    compute: { module: shaderModule, entryPoint: "error" },
  });

  const partialSumsGroup = device.createBindGroup({
    layout: partialSumsPipeline.getBindGroupLayout(0),
    entries: [
      { binding: 1, resource: maskBuffer},
      { binding: 2, resource: temperatureBuffer },
      { binding: 5, resource: temperatureMapBuffer },
      { binding: 10, resource: partialSumsBuffer },
    ],
  });

  const renderPipeline = device.createRenderPipeline({
    layout: "auto",
    vertex: { module: shaderModule, entryPoint: "vs" },
    fragment: { module: shaderModule, entryPoint: "fs", targets: [{ format: canvasFormat }] },
    primitive: { topology: "triangle-list" },
  });

  const renderGroup = device.createBindGroup({
    layout: renderPipeline.getBindGroupLayout(0),
    entries: [
      { binding: 0, resource: paramsBuffer },
      { binding: 1, resource: maskBuffer },
      { binding: 2, resource: temperatureBuffer },
      { binding: 3, resource: robotPositionsBuffer },
      { binding: 5, resource: temperatureMapBuffer },
      { binding: 6, resource: confidenceBuffer },
      { binding: 7, resource: velocityBuffer },
    ],
  });

  let renderMode = 0;
  renderModeForm.addEventListener("change", (event) => {
    if (event.target.name === "renderMode") {
      renderMode = Number(event.target.value)
    }
  });

  const paramsView = new DataView(new ArrayBuffer(paramsBuffer.size));
  const robotPositionsView = new DataView(new ArrayBuffer(robotPositionsBuffer.size));
  const robotTempsView = new DataView(new ArrayBuffer(robotTempsBuffer.size));

  let isA = true;
  const startTime = document.timeline.currentTime as number
  let last: number = startTime;
  function frame(time: number) {
    const dt = time - last;
    last = time;
    paramsView.setUint32(0, WIDTH, true);
    paramsView.setUint32(4, HEIGHT, true);
    paramsView.setUint32(8, renderMode, true);
    paramsView.setFloat32(12, dt / 1000, true);
    device.queue.writeBuffer(paramsBuffer, 0, paramsView.buffer);

    for (let i = 0; i < robots.length; i++) {
      const robot = robots[i];
      robotPositionsView.setFloat32(i * 8, robot.x, true);
      robotPositionsView.setFloat32(i * 8 + 4, robot.y, true);
      robotTempsView.setFloat32(i * 4, robot.condition, true);
    }
    device.queue.writeBuffer(robotPositionsBuffer, 0, robotPositionsView.buffer);
    device.queue.writeBuffer(robotTempsBuffer, 0, robotTempsView.buffer);

    const cmd = gpu.device.createCommandEncoder();

    const physicsPass = cmd.beginComputePass();

    physicsPass.setPipeline(physicsPipeline);
    physicsPass.setBindGroup(0, physicsBindGroups[isA ? 0 : 1]);
    physicsPass.dispatchWorkgroups(Math.ceil(WIDTH / 8), Math.ceil(HEIGHT / 8))

    physicsPass.end();

    if (!readingSensors) {
      readingSensors = true;
      const sensorPass = cmd.beginComputePass();

      sensorPass.setPipeline(sensorPipeline);
      sensorPass.setBindGroup(0, sensorGroup);
      sensorPass.dispatchWorkgroups(Math.ceil(robots.length / 64));

      sensorPass.end();

      cmd.copyBufferToBuffer(sensorValueBuffer, readSensorBuffer)
      const positions = robots.map(robot => [robot.x, robot.y] as const);
      device.queue.onSubmittedWorkDone().then(async () => {
        await readSensorBuffer.mapAsync(GPUMapMode.READ);
        const result = new Float32Array(readSensorBuffer.getMappedRange().slice(0));
        readSensorBuffer.unmap();
        readingSensors = false;
        for (let i = 0; i < robots.length; i++) {
          const robot = robots[i];
          robot.updateSensor(result[i] + (Math.random() - 1) / (TEMP_MAX_C - TEMP_MIN_C), positions[i][0], positions[i][1]);
        }
        device.queue.writeBuffer(temperatureMapBuffer, 0, sharedState.thermalMap.buffer);
        device.queue.writeBuffer(confidenceBuffer, 0, sharedState.confidence.buffer);
      });
    }

    if (!readingSums) {
      readingSums = true;
      const sumsPass = cmd.beginComputePass();

      sumsPass.setPipeline(partialSumsPipeline);
      sumsPass.setBindGroup(0, partialSumsGroup);
      sumsPass.dispatchWorkgroups(Math.ceil(SUMS / 256));

      sumsPass.end();

      cmd.copyBufferToBuffer(partialSumsBuffer, readSumsBuffer)
      device.queue.onSubmittedWorkDone().then(async () => {
        await readSumsBuffer.mapAsync(GPUMapMode.READ);
        const result = new Float32Array(readSumsBuffer.getMappedRange().slice(0));
        readSumsBuffer.unmap();
        readingSums = false;
        let errorSum = 0;
        let tempSum = 0;
        for (let i = 0; i < result.length / 2; i++) {
          errorSum += result[i*2];
          tempSum += result[i*2 + 1];
        }
        const error = errorSum / room.airSize;
        errorDiv.textContent = `Map Error: ${(error * (TEMP_MAX_C - TEMP_MIN_C)).toFixed(4)}C, Room Temp Error: ${(tempSum / room.airSize * (TEMP_MAX_C - TEMP_MIN_C)).toFixed(4)}C`
      });
    }

    const renderPass = cmd.beginRenderPass({
      colorAttachments: [{
        view: ctx.getCurrentTexture().createView(),
        clearValue: [0, 0, 0, 0],
        loadOp: "clear",
        "storeOp": "store",
      }]
    });
    renderPass.setPipeline(renderPipeline);
    renderPass.setBindGroup(0, renderGroup);
    renderPass.draw(3);
    renderPass.end();

    gpu.device.queue.submit([cmd.finish()]);
    sharedState.step(dt / 1000);
    robots.forEach(robot => robot.step(dt / 1000));
    isA = !isA;

    requestAnimationFrame(frame);
  }

  setInterval(() => {
    const time = document.timeline.currentTime as number;
    timeDiv.textContent = `${(time / 1000).toFixed(2)}s`;
  }, 500)
  requestAnimationFrame(frame);
}

setup()
