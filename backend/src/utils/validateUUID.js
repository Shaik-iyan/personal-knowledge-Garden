const { validate: isUUID } = require("uuid");

const validateUUID = (id) => {
  return isUUID(id);
};

module.exports = validateUUID;