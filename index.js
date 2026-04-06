const http = require("http");
const fs = require("fs");
const path = require("path");
const zlib = require("zlib");

const PORT = 3000;
const USERS_FILE = path.join(__dirname, "users.json");

/* =========================================================
   Part 1: Core Modules
========================================================= */

// 1. Read file in chunks and log each chunk
function readFileInChunks(filePath) {
  const readableStream = fs.createReadStream(filePath, { encoding: "utf8" });

  readableStream.on("data", (chunk) => {
    console.log("Chunk:");
    console.log(chunk);
  });

  readableStream.on("end", () => {
    console.log("Finished reading file in chunks.");
  });

  readableStream.on("error", (err) => {
    console.error("Error reading file:", err.message);
  });
}

// 2. Copy file using readable and writable streams
function copyFileUsingStreams(sourcePath, destPath) {
  const readableStream = fs.createReadStream(sourcePath);
  const writableStream = fs.createWriteStream(destPath);

  readableStream.pipe(writableStream);

  writableStream.on("finish", () => {
    console.log("File copied using streams.");
  });

  readableStream.on("error", (err) => {
    console.error("Error reading source file:", err.message);
  });

  writableStream.on("error", (err) => {
    console.error("Error writing destination file:", err.message);
  });
}

// 3. Pipeline: read file, compress it, write to another file
function compressFile(sourcePath, destPath) {
  const readableStream = fs.createReadStream(sourcePath);
  const gzip = zlib.createGzip();
  const writableStream = fs.createWriteStream(destPath);

  readableStream.pipe(gzip).pipe(writableStream);

  writableStream.on("finish", () => {
    console.log("File compressed successfully.");
  });

  readableStream.on("error", (err) => {
    console.error("Error reading file for compression:", err.message);
  });

  writableStream.on("error", (err) => {
    console.error("Error writing compressed file:", err.message);
  });

  gzip.on("error", (err) => {
    console.error("Compression error:", err.message);
  });
}

/* =========================================================
   Helpers for Part 2
========================================================= */

// Ensure users.json exists
function ensureUsersFile() {
  if (!fs.existsSync(USERS_FILE)) {
    fs.writeFileSync(USERS_FILE, JSON.stringify({ users: [] }, null, 2));
  }
}

// Read users from JSON file
function readUsersFile(callback) {
  fs.readFile(USERS_FILE, "utf8", (err, data) => {
    if (err) {
      return callback(err, null);
    }

    try {
      const parsedData = data ? JSON.parse(data) : { users: [] };

      if (!parsedData.users || !Array.isArray(parsedData.users)) {
        return callback(null, { users: [] });
      }

      callback(null, parsedData);
    } catch (parseError) {
      callback(parseError, null);
    }
  });
}

// Write users to JSON file
function writeUsersFile(data, callback) {
  fs.writeFile(USERS_FILE, JSON.stringify(data, null, 2), "utf8", callback);
}

// Parse request body
function parseRequestBody(req, callback) {
  let body = "";

  req.on("data", (chunk) => {
    body += chunk.toString();
  });

  req.on("end", () => {
    try {
      const parsedBody = body ? JSON.parse(body) : {};
      callback(null, parsedBody);
    } catch (err) {
      callback(new Error("Invalid JSON body"), null);
    }
  });

  req.on("error", (err) => {
    callback(err, null);
  });
}

// Send JSON response
function sendJson(res, statusCode, data) {
  res.writeHead(statusCode, { "Content-Type": "application/json" });
  res.end(JSON.stringify(data));
}

/* =========================================================
   Part 2: CRUD APIs using HTTP + fs
========================================================= */

ensureUsersFile();

const server = http.createServer((req, res) => {
  const { method, url } = req;

  // GET /user
  if (method === "GET" && url === "/user") {
    return readUsersFile((err, data) => {
      if (err) {
        return sendJson(res, 500, { message: "Error reading users file." });
      }

      return sendJson(res, 200, data.users);
    });
  }

  // GET /user/:id
  if (method === "GET" && /^\/user\/\d+$/.test(url)) {
    const id = Number(url.split("/")[2]);

    return readUsersFile((err, data) => {
      if (err) {
        return sendJson(res, 500, { message: "Error reading users file." });
      }

      const user = data.users.find((u) => u.id === id);

      if (!user) {
        return sendJson(res, 404, { message: "User not found." });
      }

      return sendJson(res, 200, user);
    });
  }

  // POST /user
  if (method === "POST" && url === "/user") {
    return parseRequestBody(req, (bodyErr, body) => {
      if (bodyErr) {
        return sendJson(res, 400, { message: bodyErr.message });
      }

      const { name, age, email } = body;

      if (!name || age === undefined || !email) {
        return sendJson(res, 400, {
          message: "name, age, and email are required."
        });
      }

      readUsersFile((err, data) => {
        if (err) {
          return sendJson(res, 500, { message: "Error reading users file." });
        }

        const emailExists = data.users.some((user) => user.email === email);

        if (emailExists) {
          return sendJson(res, 400, { message: "Email already exists." });
        }

        const newId =
          data.users.length > 0
            ? Math.max(...data.users.map((user) => user.id)) + 1
            : 1;

        const newUser = {
          id: newId,
          name,
          age,
          email
        };

        data.users.push(newUser);

        writeUsersFile(data, (writeErr) => {
          if (writeErr) {
            return sendJson(res, 500, { message: "Error writing users file." });
          }

          return sendJson(res, 201, { message: "User added successfully." });
        });
      });
    });
  }

  // PATCH /user/:id
  if (method === "PATCH" && /^\/user\/\d+$/.test(url)) {
    const id = Number(url.split("/")[2]);

    return parseRequestBody(req, (bodyErr, body) => {
      if (bodyErr) {
        return sendJson(res, 400, { message: bodyErr.message });
      }

      readUsersFile((err, data) => {
        if (err) {
          return sendJson(res, 500, { message: "Error reading users file." });
        }

        const userIndex = data.users.findIndex((user) => user.id === id);

        if (userIndex === -1) {
          return sendJson(res, 404, { message: "User ID not found." });
        }

        if (body.email) {
          const emailExists = data.users.some(
            (user) => user.email === body.email && user.id !== id
          );

          if (emailExists) {
            return sendJson(res, 400, { message: "Email already exists." });
          }
        }

        if (body.name !== undefined) data.users[userIndex].name = body.name;
        if (body.age !== undefined) data.users[userIndex].age = body.age;
        if (body.email !== undefined) data.users[userIndex].email = body.email;

        writeUsersFile(data, (writeErr) => {
          if (writeErr) {
            return sendJson(res, 500, { message: "Error writing users file." });
          }

          if (body.name !== undefined) {
            return sendJson(res, 200, { message: "User name updated successfully." });
          }

          if (body.age !== undefined) {
            return sendJson(res, 200, { message: "User age updated successfully." });
          }

          if (body.email !== undefined) {
            return sendJson(res, 200, { message: "User email updated successfully." });
          }

          return sendJson(res, 200, { message: "User updated successfully." });
        });
      });
    });
  }

  // DELETE /user/:id
  if (method === "DELETE" && /^\/user\/\d+$/.test(url)) {
    const id = Number(url.split("/")[2]);

    return readUsersFile((err, data) => {
      if (err) {
        return sendJson(res, 500, { message: "Error reading users file." });
      }

      const userExists = data.users.some((user) => user.id === id);

      if (!userExists) {
        return sendJson(res, 404, { message: "User ID not found." });
      }

      const updatedUsers = data.users.filter((user) => user.id !== id);

      writeUsersFile({ users: updatedUsers }, (writeErr) => {
        if (writeErr) {
          return sendJson(res, 500, { message: "Error writing users file." });
        }

        return sendJson(res, 200, { message: "User deleted successfully." });
      });
    });
  }

  // Route not found
  return sendJson(res, 404, { message: "Route not found." });
});

/* =========================================================
   Start server
========================================================= */

server.listen(PORT, () => {
  console.log(`Server is running on http://localhost:${PORT}`);

  
});