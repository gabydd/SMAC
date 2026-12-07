struct Params {
    width: u32,
    height: u32,
    renderMode: u32,
    dt: f32,
};

struct VertexOut {
    @builtin(position) pos: vec4<f32>,
    @location(0) uv: vec2<f32>,
};

@group(0) @binding(0) var<uniform> params: Params;
@group(0) @binding(1) var<storage, read> mask: array<u32>;
@group(0) @binding(2) var<storage, read_write> temperature: array<f32>;
@group(0) @binding(3) var<storage, read> robotPositions: array<vec2<f32>>;
@group(0) @binding(4) var<storage, read_write> sensorValue: array<f32>;
@group(0) @binding(5) var<storage, read> temperatureMap: array<f32>;
@group(0) @binding(6) var<storage, read> confidence: array<f32>;
@group(0) @binding(7) var<storage, read> velocity: array<vec2<f32>>;
@group(0) @binding(8) var<storage, read> tempIn: array<vec2<f32>>;
@group(0) @binding(9) var<storage, read_write> tempOut: array<vec2<f32>>;
@group(0) @binding(10) var<storage, read_write> partialSums: array<vec2<f32>>;
@group(0) @binding(11) var<storage, read> robotTemps: array<f32>;

@compute @workgroup_size(256)
fn error(@builtin(global_invocation_id) id: vec3<u32>) {
  let elements = arrayLength(&temperatureMap);
  let sums = arrayLength(&partialSums);

  if (id.x >= sums) {
    return;
  }

  var sum = vec2<f32>(0.0, 0.0);

  for (var idx: u32 = id.x; idx < elements; idx += sums) {
    if (mask[idx] != 0u) {
        continue;
    }
    let err = temperatureMap[idx] - temperature[idx];
    sum.x += err*err;
    let tempDiff = abs(0.5 - temperature[idx]);
    sum.y += select(0, tempDiff, tempDiff > 0.02);
  }

  partialSums[id.x] = sum;
}

fn toCell(pos: vec2<f32>) -> vec2<u32> {
    return clamp(vec2<u32>(u32(pos.x * f32(params.width)), u32(pos.y * f32(params.height))), vec2<u32>(0, 0), vec2<u32>(params.width - 1u, params.height - 1u));
}

fn idx(x: u32, y: u32) -> u32 {
    return y * params.width + x;
}
@compute @workgroup_size(8, 8)
fn physics(@builtin(global_invocation_id) id: vec3<u32>) {
    let i = idx(id.x, id.y);
    if (mask[i] != 0u) { 
        tempOut[i] = tempIn[i];
        temperature[i] = tempOut[i].x;
        return;
    }
    if (id.x < 1 || id.y < 1 || id.x > params.width - 2 || id.y > params.height - 2) { return; }
    let velCenter = (1 - length(velocity[i]));
    let center = tempIn[i].x;

    let iLeft = idx(id.x+1, id.y);
    let left = select(center, tempIn[iLeft].x, mask[iLeft] != 1u);

    let iRight = idx(id.x-1, id.y);
    let right = select(center, tempIn[iRight].x, mask[iRight] != 1u);

    let iTop = idx(id.x, id.y + 1);
    let top = select(center, tempIn[iTop].x, mask[iTop] != 1u);

    let iBottom = idx(id.x, id.y - 1);
    let bottom = select(center, tempIn[iBottom].x, mask[iBottom] != 1u);

    let actuatedCenter = tempIn[i].y;

    let actuatedLeft = select(actuatedCenter, tempIn[iLeft].y, mask[iLeft] != 1u);
    let actuatedRight = select(actuatedCenter, tempIn[iRight].y, mask[iRight] != 1u);
    let actuatedTop = select(actuatedCenter, tempIn[iTop].y, mask[iTop] != 1u);
    let actuatedBottom = select(actuatedCenter, tempIn[iBottom].y, mask[iBottom] != 1u);

    tempOut[i].x = mix(tempIn[i].x + 0.24 * (left + right + top + bottom - 4.0 * center), 0.5, 0.0001);
    var nextActuated = mix(actuatedCenter + 0.24 * (actuatedLeft + actuatedRight + actuatedTop + actuatedBottom - 4.0 * actuatedCenter), 0.5, 0.0001);

    for (var k = 0u; k < arrayLength(&robotPositions); k++) {
        let robotPosition = robotPositions[k];
        let dist = length(robotPosition - vec2<f32>(id.xy));
        if (dist < 2 && robotTemps[k] != -1) {
            let s = 0.45 * (1.0 - dist / 2.0);
            nextActuated = mix(nextActuated, robotTemps[k], s);
        }
    }
    let change = (nextActuated - 0.5) * 0.01;
    tempOut[i].x = clamp(tempOut[i].x + change, 0.0, 1.0);
    tempOut[i].y = nextActuated - change;
    temperature[i] = tempOut[i].x;
}

@compute @workgroup_size(64)
fn sensor(@builtin(global_invocation_id) id: vec3<u32>) {
    let i = id.x;
    let pos = robotPositions[i];
    let cell = vec2<u32>(pos);
    sensorValue[i] = temperature[cell.y * params.width + cell.x];
}

const POSITIONS = array<vec2<f32>, 3>(vec2(-1.0, -1.0), vec2(3.0, -1.0), vec2(-1.0, 3.0));
@vertex
fn vs(@builtin(vertex_index) idx: u32) -> VertexOut {
    // one large triangle
    let pos = POSITIONS[idx];
    return VertexOut(vec4<f32>(pos, 0.0, 1.0), pos * 0.5 + 0.5);
}

fn getConfidenceColor(confidence: f32) -> vec4<f32> {
    let low  = vec4<f32>(1.0, 0.1, 0.1, 1.0);
    let mid  = vec4<f32>(1.0, 0.8, 0.0, 1.0);
    let high = vec4<f32>(0.1, 0.9, 0.2, 1.0);
    
    let firstHalf  = mix(low, mid, confidence * 2.0);
    let secondHalf = mix(mid, high, (confidence - 0.5) * 2.0);
    
    return select(secondHalf, firstHalf, confidence < 0.5);
}
@fragment
fn fs(in: VertexOut) -> @location(0) vec4<f32> {
    let cell = toCell(in.uv.xy);
    let i = cell.y * params.width + cell.x;

    for (var k = 0u; k < arrayLength(&robotPositions); k++) {
        let robotPosition = robotPositions[k];
        if (length(vec2<f32>(in.uv.x * f32(params.width), in.uv.y * f32(params.height)) - robotPosition) < 2) {
            return vec4<f32>(0.8, 0.8, 0.8, 1.0);
        }
    }
    let m = mask[i];
    if (m == 1u) { return vec4<f32>(0.04, 0.03, 0.1, 1.0); } // Wall
    if (m == 2u) { return vec4<f32>(0.6, 0.6, 0.6, 1.0); } // Wall

    // air
    if (params.renderMode == 2u) {
        // confidence
        return getConfidenceColor(confidence[i]);
    }
    if (params.renderMode == 3u) {
        return getConfidenceColor(velocity[i].y * 0.5 + 0.5);
    }
    var temp = temperature[i];
    if (params.renderMode == 1u) {
        temp = temperatureMap[i];
    }
    const cold = vec4<f32>(0.14, 0.3, 1.0, 1.0);
    const cool = vec4<f32>(0.14, 0.5, 0.85, 1.0);
    const room = vec4<f32>(0.24, 0.8, 0.4, 1.0);
    const warm = vec4<f32>(0.7, 0.4, 0.4, 1.0);
    const hot = vec4<f32>(1.0, 0.3, 0.14, 1.0);
    if (temp < 0.25) {
        return mix(cool, cold, temp / 0.25);
    } if (temp < 0.5) {
        return mix(cold, room, (temp - 0.25) / 0.25);
    } if (temp < 0.75) {
        return mix(room, warm, (temp - 0.5) / 0.25);
    } else {
        return mix(warm, hot, (temp - 0.75) / 0.25);
    }
}
