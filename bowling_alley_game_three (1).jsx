import React, { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import * as CANNON from "cannon-es";

/**
 * Bowling Alley — Front View (Perspective)
 * Three.js + Cannon-ES
 * ------------------------------------------------------------
 * Controls
 * - ← / → or A / D: aim left/right while on the approach
 * - SPACE: hold to charge, release to roll
 * - R: reset pins & ball
 */

export default function BowlingGame() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [ui, setUi] = useState({
    status: "Hold SPACE to charge, release to roll",
    knocked: 0,
    shots: 0,
    power: 0, // 0..1
  });

  useEffect(() => {
    if (!mountRef.current) return;

    // --- Core THREE setup ---
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x0b1020);

    const renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setSize(mountRef.current.clientWidth, mountRef.current.clientHeight);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    mountRef.current.appendChild(renderer.domElement);

    // --- Constants (lane)
    const LANE_LEN = 18; // compact lane
    const LANE_W = 1.6;
    const LANE_THICK = 0.1;

    // --- Camera (PERSPECTIVE FRONT VIEW)
    const camera = new THREE.PerspectiveCamera(
      55,
      mountRef.current.clientWidth / mountRef.current.clientHeight,
      0.1,
      100
    );
    const START_Z = -LANE_LEN / 2 + 2.0; // matches ball start
    camera.position.set(0, 1.6, START_Z - 3.2); // a bit behind the ball
    camera.lookAt(0, 0.35, START_Z + 6);

    // --- Lights (simple)
    const hemi = new THREE.HemisphereLight(0xffffff, 0x223355, 0.7);
    scene.add(hemi);
    const dir = new THREE.DirectionalLight(0xffffff, 0.6);
    dir.position.set(-3, 6, -4);
    dir.castShadow = true;
    dir.shadow.mapSize.set(1024, 1024);
    scene.add(dir);

    // --- Cannon world ---
    const world = new CANNON.World({ gravity: new CANNON.Vec3(0, -9.82, 0) });
    world.broadphase = new CANNON.SAPBroadphase(world);
    world.solver.iterations = 16; // a tad higher for stability
    world.allowSleep = true;
    // Stronger, more stable contacts
    world.defaultContactMaterial.friction = 0.02;
    world.defaultContactMaterial.restitution = 0.0;
    world.defaultContactMaterial.contactEquationStiffness = 1e7;
    world.defaultContactMaterial.contactEquationRelaxation = 3;
    world.defaultContactMaterial.frictionEquationStiffness = 1e7;
    world.defaultContactMaterial.frictionEquationRelaxation = 3;

    // Materials
    const laneMat = new CANNON.Material("lane");
    const ballMat = new CANNON.Material("ball");
    const pinMat = new CANNON.Material("pin");

    world.addContactMaterial(new CANNON.ContactMaterial(laneMat, ballMat, { friction: 0.02, restitution: 0.03 }));
    world.addContactMaterial(new CANNON.ContactMaterial(pinMat, ballMat, { friction: 0.15, restitution: 0.35 }));
    world.addContactMaterial(new CANNON.ContactMaterial(laneMat, pinMat, { friction: 0.2, restitution: 0.0 }));

    // --- Lane / environment ---
    const wood = new THREE.MeshStandardMaterial({ color: 0xb07a3b, roughness: 0.5, metalness: 0.0 });
    const dark = new THREE.MeshStandardMaterial({ color: 0x19222e, roughness: 0.9 });
    const white = new THREE.MeshStandardMaterial({ color: 0xf4f4f4, roughness: 0.35 });

    const laneGeo = new THREE.BoxGeometry(LANE_W, LANE_THICK, LANE_LEN);
    const laneMesh = new THREE.Mesh(laneGeo, wood);
    laneMesh.receiveShadow = true;
    laneMesh.position.set(0, 0, 0);
    scene.add(laneMesh);

    const laneBody = new CANNON.Body({
      type: CANNON.Body.STATIC,
      material: laneMat,
      shape: new CANNON.Box(new CANNON.Vec3(LANE_W / 2, LANE_THICK / 2, LANE_LEN / 2)),
    });
    laneBody.position.set(0, 0, 0);
    world.addBody(laneBody);

    const approach = new THREE.Mesh(new THREE.BoxGeometry(LANE_W * 1.2, 0.05, 3.2), dark);
    approach.receiveShadow = true;
    approach.position.set(0, -0.025, -LANE_LEN / 2 - 1.6);
    scene.add(approach);

    const wallH = 0.4, wallT = 0.1;
    const leftWall = new THREE.Mesh(new THREE.BoxGeometry(wallT, wallH, LANE_LEN), white);
    leftWall.position.set(-LANE_W / 2 - wallT / 2, wallH / 2, 0);
    const rightWall = leftWall.clone();
    rightWall.position.x = LANE_W / 2 + wallT / 2;
    scene.add(leftWall, rightWall);

    const leftWallBody = new CANNON.Body({ type: CANNON.Body.STATIC, material: laneMat });
    leftWallBody.addShape(new CANNON.Box(new CANNON.Vec3(wallT / 2, wallH / 2, LANE_LEN / 2)));
    leftWallBody.position.set(-LANE_W / 2 - wallT / 2, wallH / 2, 0);
    world.addBody(leftWallBody);

    const rightWallBody = new CANNON.Body({ type: CANNON.Body.STATIC, material: laneMat });
    rightWallBody.addShape(new CANNON.Box(new CANNON.Vec3(wallT / 2, wallH / 2, LANE_LEN / 2)));
    rightWallBody.position.set(LANE_W / 2 + wallT / 2, wallH / 2, 0);
    world.addBody(rightWallBody);

    const backstop = new THREE.Mesh(new THREE.BoxGeometry(LANE_W, 0.8, 0.2), white);
    backstop.position.set(0, 0.4, LANE_LEN / 2 + 0.1);
    scene.add(backstop);
    const backstopBody = new CANNON.Body({ type: CANNON.Body.STATIC, material: laneMat });
    backstopBody.addShape(new CANNON.Box(new CANNON.Vec3(LANE_W / 2, 0.4, 0.1)));
    backstopBody.position.set(0, 0.4, LANE_LEN / 2 + 0.1);
    world.addBody(backstopBody);

    // --- Ball ---
    const BALL_R = 0.11;
    const ballGeo = new THREE.SphereGeometry(BALL_R, 32, 32);
    const ballMesh = new THREE.Mesh(ballGeo, new THREE.MeshStandardMaterial({ color: 0x2aa1ff, roughness: 0.4 }));
    ballMesh.castShadow = true;
    scene.add(ballMesh);

    const ballBody = new CANNON.Body({ mass: 6.8, material: ballMat, allowSleep: true, sleepSpeedLimit: 0.05, sleepTimeLimit: 1.2 });
    ballBody.addShape(new CANNON.Sphere(BALL_R));
    world.addBody(ballBody);

    // --- Pins ---
    const PIN_H = 0.38, PIN_R_TOP = 0.035, PIN_R_BOT = 0.055;
    const pinGeometry = new THREE.CylinderGeometry(PIN_R_TOP, PIN_R_BOT, PIN_H, 16);
    pinGeometry.translate(0, 0, 0);
    const pinMaterial = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.45 });

    function createPinMesh() {
      const m = new THREE.Mesh(pinGeometry, pinMaterial);
      m.castShadow = true;
      return m;
    }

    function makePinBody() {
      const body = new CANNON.Body({
        mass: 1.5,
        material: pinMat,
        angularDamping: 0.45,
        linearDamping: 0.02,
        allowSleep: true,
        sleepSpeedLimit: 0.05,
        sleepTimeLimit: 0.6,
      });
      const cyl = new CANNON.Cylinder(PIN_R_TOP, PIN_R_BOT, PIN_H, 16);
      const q = new CANNON.Quaternion();
      q.setFromEuler(0, 0, Math.PI / 2); // axis -> Y
      body.addShape(cyl, new CANNON.Vec3(0, 0, 0), q); // FIX: upright collision shape
      // flat base: no extra bottom sphere
      // simple pin: cylinder only (flat base & head)
      body.sleep(); // start asleep for stability; wakes on impact
      return body;
    }

    const pins: { mesh: THREE.Mesh; body: CANNON.Body; start: CANNON.Vec3 }[] = [];

    function rackPins() {
      for (const p of pins) { scene.remove(p.mesh); world.removeBody(p.body); }
      pins.length = 0;

      const A = 0.3048; // 12" between centers
      const dx = A;
      const dz = (A * Math.sqrt(3)) / 2; // ≈ 0.2646
      const backRowZ = LANE_LEN / 2 - 1.5;

      for (let r = 1; r <= 4; r++) {
        const count = r;
        const z = backRowZ - (4 - r) * dz;
        for (let i = 0; i < count; i++) {
          const x = -((count - 1) * dx) / 2 + i * dx;
          const y = PIN_H / 2 + LANE_THICK / 2 + 0.0005; // tiny lift to avoid initial overlap & jitter
          const mesh = createPinMesh();
          mesh.position.set(x, y, z);
          scene.add(mesh);
          const body = makePinBody();
          body.position.set(x, y, z);
          world.addBody(body);
          pins.push({ mesh, body, start: new CANNON.Vec3(x, y, z) });
        }
      }
    }

    // --- Start state ---
    const startBall = () => {
      const startZ = -LANE_LEN / 2 + 2.0;
      ballBody.velocity.setZero();
      ballBody.angularVelocity.setZero();
      ballBody.position.set(0, BALL_R + LANE_THICK / 2 + 0.001, startZ);
      ballBody.quaternion.set(0, 0, 0, 1);
      ballMesh.position.set(ballBody.position.x, ballBody.position.y, ballBody.position.z);
      ballMesh.quaternion.set(ballBody.quaternion.x, ballBody.quaternion.y, ballBody.quaternion.z, ballBody.quaternion.w);
    };

    rackPins();
    startBall();

    // --- Keyboard controls ---
    let canLaunch = true;
    let aimX = 0;
    const held: Record<string, boolean> = { left: false, right: false, charging: false };

    let power = 0; // 0..1
    const CHARGE_TIME = 1.0;
    const MOVE_SPEED = 1.9; // m/s

    function clampAim(x: number) {
      return THREE.MathUtils.clamp(x, -LANE_W / 2 + BALL_R * 1.1, LANE_W / 2 - BALL_R * 1.1);
    }

    const onKeyDown = (e: KeyboardEvent) => {
      const k = e.code;
      if (k === "ArrowLeft" || k === "KeyA") held.left = true;
      if (k === "ArrowRight" || k === "KeyD") held.right = true;
      if (k === "Space") {
        e.preventDefault();
        if (canLaunch && !held.charging) { held.charging = true; power = 0; setUi((u) => ({ ...u, status: "Charging...", power: 0 })); }
      }
      if (k === "KeyR") resetRack();
    };

    const onKeyUp = (e: KeyboardEvent) => {
      const k = e.code;
      if (k === "ArrowLeft" || k === "KeyA") held.left = false;
      if (k === "ArrowRight" || k === "KeyD") held.right = false;
      if (k === "Space") {
        e.preventDefault();
        if (held.charging && canLaunch) {
          held.charging = false;
          canLaunch = false;
          rollTime = 0; // start roll timer
          const v = THREE.MathUtils.lerp(6, 11, power);
          ballBody.velocity.set(0, 0, v);
          ballBody.wakeUp();
          setUi((u) => ({ ...u, shots: u.shots + 1, status: `Rolling... ${MAX_ROLL.toFixed(1)}s` }));
        }
      }
    };

    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);

    // --- Helpers: scoring and reset ---
    function pinsDownCount() {
      let n = 0;
      for (const p of pins) {
        const up = new CANNON.Vec3(0, 1, 0);
        const localUp = p.body.quaternion.vmult(new CANNON.Vec3(0, 1, 0));
        const angle = Math.acos(Math.min(1, Math.max(-1, localUp.dot(up) / (localUp.length() * up.length()))));
        const tipped = angle > 0.35 || p.body.position.y < PIN_H * 0.3 + LANE_THICK / 2;
        if (tipped) n++;
      }
      return n;
    }

    let settleTimer = 0;
    let rollTime = 0;
    const MAX_ROLL = 10;
    function allSleepingOrSlow() {
      const threshold = 0.08;
      for (const p of pins) {
        if (p.body.velocity.length() > threshold || p.body.angularVelocity.length() > threshold) return false;
      }
      if (ballBody.velocity.length() > threshold || ballBody.angularVelocity.length() > threshold) return false;
      return true;
    }

    function resetRack() {
      startBall();
      canLaunch = true;
      held.left = held.right = held.charging = false;
      power = 0;
      setUi((u) => ({ ...u, status: "Hold SPACE to charge, release to roll", knocked: 0, power: 0 }));
      for (const p of pins) {
        p.body.velocity.setZero();
        p.body.angularVelocity.setZero();
        p.body.position.copy(p.start);
        p.body.quaternion.set(0, 0, 0, 1);
        p.mesh.position.set(p.start.x, p.start.y, p.start.z);
        p.mesh.quaternion.set(0, 0, 0, 1);
        p.body.sleep();
      }
    }

    // --- Animation loop ---
    const clock = new THREE.Clock();
    let raf = 0;
    function animate() {
      const dt = Math.min(clock.getDelta(), 1 / 30);
      if (canLaunch) {
        if (held.left) aimX -= MOVE_SPEED * dt;
        if (held.right) aimX += MOVE_SPEED * dt;
        aimX = clampAim(aimX);
        ballBody.position.x = aimX;
        ballBody.velocity.setZero();
        ballBody.angularVelocity.setZero();
        if (held.charging) { power = Math.min(1, power + dt / CHARGE_TIME); setUi((u) => (u.power !== power ? { ...u, power } : u)); }
      }

      world.step(1 / 60, dt, 3);

      // Sync meshes
      ballMesh.position.set(ballBody.position.x, ballBody.position.y, ballBody.position.z);
      ballMesh.quaternion.set(ballBody.quaternion.x, ballBody.quaternion.y, ballBody.quaternion.z, ballBody.quaternion.w);
      for (const p of pins) {
        p.mesh.position.set(p.body.position.x, p.body.position.y, p.body.position.z);
        p.mesh.quaternion.set(p.body.quaternion.x, p.body.quaternion.y, p.body.quaternion.z, p.body.quaternion.w);
      }

      // End-of-roll settle detection + 10s timer
      if (!canLaunch) {
        rollTime += dt;
        const remain = Math.max(0, MAX_ROLL - rollTime);
        setUi((u) => ({ ...u, status: `Rolling... ${remain.toFixed(1)}s` }));

        let shouldEnd = false;
        if (rollTime >= MAX_ROLL) {
          shouldEnd = true;
        } else if (allSleepingOrSlow()) {
          settleTimer += dt;
          if (settleTimer > 1.0) shouldEnd = true;
        } else {
          settleTimer = 0;
        }

        if (shouldEnd) {
          const k = pinsDownCount();
          setUi((u) => ({ ...u, status: k === 10 ? 'Strike!' : `${k} down`, knocked: k, power: 0 }));
          ballBody.velocity.setZero();
          ballBody.angularVelocity.setZero();
          rackPins();
          startBall();
          canLaunch = true;
          settleTimer = 0;
          rollTime = 0;
        }
      }

      // Follow camera (3rd‑person behind the ball)
      const camTarget = new THREE.Vector3(
        ballMesh.position.x,
        1.6,
        ballMesh.position.z - 3.0
      );
      camera.position.lerp(camTarget, 0.1);
      camera.lookAt(ballMesh.position.x, 0.35, ballMesh.position.z + 6);

      renderer.render(scene, camera);
      raf = requestAnimationFrame(animate);
    }
    animate();

    // --- Resize ---
    const onResize = () => {
      if (!mountRef.current) return;
      const w = mountRef.current.clientWidth;
      const h = mountRef.current.clientHeight;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    window.addEventListener("resize", onResize);

    // --- Clean up ---
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", onResize);
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      renderer.dispose();
      mountRef.current?.removeChild(renderer.domElement);
    };
  }, []);

  // Power bar width (0..100%)
  const barWidth = `${Math.round((ui.power || 0) * 100)}%`;

  return (
    <div className="relative w-full h-[80vh] bg-slate-950 rounded-2xl overflow-hidden">
      <div ref={mountRef} className="absolute inset-0" />

      {/* HUD */}
      <div className="pointer-events-none absolute top-0 left-0 right-0 p-4 flex items-start justify-between text-white">
        <div className="pointer-events-auto bg-black/40 backdrop-blur px-4 py-2 rounded-2xl shadow min-w-[260px]">
          <div className="text-sm opacity-80">Bowling Alley — Front View</div>
          <div className="text-base font-semibold">{ui.status}</div>
          <div className="text-sm opacity-80">Pins: {ui.knocked}/10 · Shots: {ui.shots}</div>
          {/* Power bar */}
          <div className="mt-2 h-2 rounded-full bg-white/20 overflow-hidden">
            <div className="h-full bg-white/80" style={{ width: barWidth }} />
          </div>
        </div>
        <div className="pointer-events-auto flex gap-2">
          <button
            onClick={() => {
              const ev = new KeyboardEvent("keydown", { code: "KeyR" });
              window.dispatchEvent(ev);
            }}
            className="bg-white/10 hover:bg-white/20 transition px-4 py-2 rounded-xl border border-white/20"
          >
            Reset (R)
          </button>
        </div>
      </div>

      {/* Help footer */}
      <div className="pointer-events-none absolute bottom-0 left-0 right-0 p-3 text-center text-xs text-white/80">
        Aim with <span className="mx-1 inline-block rounded bg-white/10 px-1">←/→</span> or <span className="mx-1 inline-block rounded bg-white/10 px-1">A/D</span> · Hold <span className="mx-1 inline-block rounded bg-white/10 px-1">SPACE</span> to charge · Release to roll
      </div>
    </div>
  );
}
