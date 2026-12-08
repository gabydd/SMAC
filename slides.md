---
theme: default
title: SMAC Simultanious (Temperature) Mapping and Conditioning
routerMode: hash
---

# SMAC: Simultanious (Temperature) Mapping and Conditioning

---
layout: image-right

image: ./images/office_diffuser.jpg
---

# The Problem (what even is conditioning?)

- Temperature has many sources
  - HVAC
  - Windows
  - Heat sources: (Humans, Computers)
  - Walls
- Rooms are conditioned with HVAC systems
- Sensors only in finite spaces

---

# How Can We Use Robotics?

- Robots can be mobile sensors
- Robots can be mobile conditioners
- Can they do both at once?

---

# Some things we know about air
  - Air is a fluid, and we can model it as incompressible
  - Air moves somewhat by hot air rising, but mostly from HVAC system
  - Air creates a temperature gradient near hot or cold regions
  - Can warm up air, but harder to cool it down unless you mix it

---

# Fluid simulation

- Want to run on a gpu
- In computational fluid dynamics, we try and model Navier-Stokes
- advection: where the fluid is moving towards
- pressure: acceleration from forces
- diffusion: the viscosity, effects how much the fluid flows
- forces: external forces, not from the fluid
- One option is stable fluids
- Another is lattice brotzman method
- Can approximate instead

---

# The Robot

- Omni wheel base
- Heater + Fan near base
- Sensor at top of robot
  - Ultrasonic temperature sensor, expensive but fast
  - Other sensors have some lag, but much cheaper

---
layout: image
image: ./images/first.png
---

# Fixed grid

---
layout: image
image: ./images/A_star_random.png
---

# Random Direction A*

---
layout: image
image: ./images/map_noise.png
---

# Sensor Noise

---
layout: image
image: ./images/heat_spread.png
---

# Heat Spread

---
layout: image
image: ./images/tile_pathing.png
---

# Tile Pathing

---
layout: image
image: ./images/error.png
---

# Mapping Error

---
layout: image
image: ./images/gradient.png
---

# Temperature Error Following

---
layout: image
image: ./images/split_states.png
---

# State Machine

---
layout: image
image: ./images/first_smac.png
---

# First Attempt at SMAC

---

# Lets try and model our problem now

- Minimize mapping error
- Minimize room temperature error from setpoint
- Use MSE, as large errors should be heavily weighted
- We don't know the real temperature so need subsitutes
- Alongside temperature map, an array of confidence values
- Maximize our confidence across the grid

---

# Simulation structure

- No fancy physics just slowly moving towards neighbour cell temperatures
- Fixed hot and cold sources (HVAC/person/bad wall/hot computer)
- As robot heat/cool is below sensor, model as second grid that mixes with temperature at sensor
- This gives, hot/cold spots, gradients, robot can change environment
- Not physically accurate

---

# Shared Between Swarm

- We consider the robots to have a shared board where they record sensor readings
- This shared board can calculates some summaries such as splitting the grid into fixed tiles
- Confidence in a sensor reading decays over time

---

# Robot structure

- Choose a goal based on the tiles instead of considering every cell
- Run A* to get to goal weighted to maximize the paths utility
- Every step move towards the current cell in the path
- Based on the sensor reading decide how to condition the cell

---

# Goal choosing

- The tiles include a summary average confidence of cells, and the largest temperature error in the tile
- We score each tile to pick one with low confidence and or high temperature error, and modify the score by distance so we only move far away if really needed
- We add a little bit of randomness to randomly pick between closely scored

---

# Path finding

- We assume that we have a map and localization
- We use A* where the weight of each edge is adjusted by the information gain and temperature error
- This plus goal choosing lets use try and minimize the global error

---

# Conditioning

- We condition based on the tile instead of the current cell
- We don't condition if our confidence is low and when the temperature is near our setpoint
- The strength we condition at is based on how strong the temperature error is

---

# How Well Does This Work

- Two robots are able to keep the room temperature error below 1 celsius while improving the mapping error
- Works theoritically but not entirely practical
- Rooms mostly have fixed hot and cold spots
- Highest score goal + A* is not entirely predictable

---

# How It Can Be Improved

- Follow gradients to find hot and cold spot
- Map spot + condition it
- Coordination between robots
- Better model for sensor error and time decay confidence
- Maximize thermal comfort
- Minimize the energy used

---

# Other applications

- Instead of robot conditioning use information to adjust HVAC
- Putting out forest fires
