function Player(game, data, local) {
    this.data = data;
    this.simulated = local;
    var sprite = this.sprite = game.add.sprite(data.x, data.y, data.color);
    sprite.data = data;
    this.facing = data.x < game.width / 2 ? 1 : -1;
    sprite.animations.add('left', [0, 1, 2, 3], 10, true);
    sprite.animations.add('right', [5, 6, 7, 8], 10, true);
    this.animate(0);

    if (!local) {
        this.movement = new RemoteMovement();
        return;
    }

    this.movement = new MovementSender();
    this.contacts = new Set();
    if (data.bot) this.bot = new Bot(layer, data.color, this.contacts);
    else {
        var pointer = game.make.graphics(0, 0);
        pointer.lineStyle(3, 0x171534);
        pointer.beginFill(0xffffff);
        pointer.drawPolygon([13, -16, 35, -16, 24, -5]);
        pointer.endFill();
        sprite.addChild(pointer);
    }
    this.jumpHoldTimer = 0;
    game.physics.enable(sprite);
    sprite.body.bounce.y = 0.08;
    sprite.body.gravity.y = this.physicsInfo.GRAVITY;
    sprite.body.collideWorldBounds = true;
    sprite.body.maxVelocity.x = this.physicsInfo.X_MAX_VELOCITY;
    sprite.body.maxVelocity.y = this.physicsInfo.Y_MAX_VELOCITY;
}

// Phaser reports the floor every frame. Require separation before another
// touch so overlapping players cannot continuously reclaim the same tile.
Player.prototype.releaseContacts = function () {
    const body = this.sprite.body;
    for (const tile of this.contacts) {
        if (body.right < tile.left - 1 || body.x > tile.right + 1 ||
            body.bottom < tile.top - 1 || body.y > tile.bottom + 1) this.contacts.delete(tile);
    }
};

Player.prototype.updateGear = function (serverTime) {
    const frozen = this.data.frozenUntil > serverTime;
    if (frozen && !this.ice) {
        this.ice = this.sprite.addChild(game.make.sprite(-6, -6, 'ice'));
    }
    if (this.ice) {
        this.ice.visible = frozen;
        const remaining = this.data.frozenUntil - serverTime;
        this.ice.alpha = remaining < 500 ? .6 + .4 * Math.cos(remaining / 40) : 1;
    }
    if (frozen && !this.frozen) {
        const { x, y } = this.data;
        this.sprite.position.set(x, y);
        this.animate(0);
        if (this.simulated) {
            this.sprite.body.reset(x, y);
            this.movement = new MovementSender();
        } else {
            this.movement = new RemoteMovement();
        }
    }
    this.frozen = frozen;
    if (this.simulated) this.sprite.body.enable = !frozen;
    if (this.data.armed && !this.gun) {
        this.gun = this.sprite.addChild(game.make.sprite(0, 39, 'freeze-gun'));
        this.gun.anchor.set(.5);
    }
    if (this.gun) {
        this.gun.visible = this.data.armed && !frozen;
        this.gun.x = 24 + this.facing * 22;
        this.gun.scale.set(.62 * this.facing, .62);
    }
};

Player.prototype.physicsInfo = {
    RIGHTWARD_ACC: 2100,
    LEFTWARD_ACC: -2100,
    STILLNESS_ERR_BOUND: 50,
    STILLNESS_LEFT_SLOWDOWNACC: 1800,
    STILLNESS_RIGHT_SLOWDOWNACC: -1800,
    X_MAX_VELOCITY: 500,
    Y_MAX_VELOCITY: 900,
    GRAVITY: 1000,
    walljump: {
        Y_VELOCITY: 300,
        X_VELOCITY: 450
    },
    jump: {
        Y_VELOCITY: -500,
        JUMP_HOLDTIMER_MIN: 9,
        JUMP_HOLDTIMER_MAX: 12,
        ADDITIONAL_JUMP_VELOCITY: 50,
        DOWN_VELOCITY: 50
    }
};

Player.prototype.animate = function (direction) {
    if (direction === this.direction) return;
    this.direction = direction;
    if (direction) this.facing = direction;
    if (direction) {
        this.sprite.animations.play(direction < 0 ? 'left' : 'right');
    } else {
        this.sprite.animations.stop();
        this.sprite.frame = 4;
    }
};

Player.prototype.updateLocal = function (cursors, now) {
    var body = this.sprite.body;
    var physics = this.physicsInfo;
    var left = cursors.left.isDown;
    var right = cursors.right.isDown;
    this.animate(left ? -1 : right ? 1 : 0);

    if (left) {
        body.acceleration.x = physics.LEFTWARD_ACC;
    } else if (right) {
        body.acceleration.x = physics.RIGHTWARD_ACC;
    } else if (Math.abs(body.velocity.x) < physics.STILLNESS_ERR_BOUND) {
        body.velocity.x = 0;
        body.acceleration.x = 0;
    } else {
        body.acceleration.x = body.velocity.x < 0 ?
            physics.STILLNESS_LEFT_SLOWDOWNACC : physics.STILLNESS_RIGHT_SLOWDOWNACC;
    }

    if (body.blocked.left && right) {
        body.velocity.y -= physics.walljump.Y_VELOCITY;
        body.velocity.x += physics.walljump.X_VELOCITY;
    }
    if (body.blocked.right && left) {
        body.velocity.y -= physics.walljump.Y_VELOCITY;
        body.velocity.x -= physics.walljump.X_VELOCITY;
    }

    if (cursors.up.isDown) {
        if (body.onFloor()) {
            body.velocity.y = physics.jump.Y_VELOCITY;
            this.jumpHoldTimer = 0;
        } else {
            this.jumpHoldTimer++;
            if (this.jumpHoldTimer >= physics.jump.JUMP_HOLDTIMER_MIN &&
                this.jumpHoldTimer <= physics.jump.JUMP_HOLDTIMER_MAX) {
                body.velocity.y -= physics.jump.ADDITIONAL_JUMP_VELOCITY;
            }
        }
    }
    if (cursors.down.isDown) {
        body.velocity.y += physics.jump.DOWN_VELOCITY;
    }

    // Arcade copies the resolved body position to the sprite in postUpdate.
    return this.movement.sample(body, this.direction, now);
};

Player.prototype.updateRemote = function (now) {
    var direction = this.movement.apply(this.sprite, now);
    if (direction !== undefined) this.animate(direction);
};
