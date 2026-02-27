const express = require('express');
const app = express();
const mongoose = require('mongoose');
const eValidator = require('email-validator');
const cors = require('cors');
const cookieParser = require('cookie-parser');
const crypto = require('crypto');
const {sendMail} = require('./nodeMailer');

const jwt = require('jsonwebtoken');
const JWT_KEY = 'heuiwyr8934y2quxi';

const allowedOrigins = ['http://192.168.216.71:5500', 'http://192.168.1.103:5500','http://192.168.1.104:5500','*', 'http://192.168.1.103:5503']; // for cookies always specify the domain 
const corsOptions = {
    origin: function(origin, callback) {
        if (allowedOrigins.includes(origin)) {
            callback(null, true);
        } else {
            callback(new Error('Not allowed by CORS'));
        }
    },
    credentials: true,
    methods: ["GET", "POST", "PUT", "DELETE"],
    allowedHeaders: ["Content-Type", "Authorization"]
};

app.use(cors(corsOptions));
app.use(cookieParser());
app.use(express.json());

// Listen on port 3000
app.listen(3000, () => {
    console.log('Server is listening on port 3000');
});
//password - dI6kE9uAnxNtWG0W
const db_link = "mongodb+srv://user:dI6kE9uAnxNtWG0W@cluster0.aahid8o.mongodb.net/?retryWrites=true&w=majority&appName=Cluster0";
mongoose.connect(db_link)
    .then(() => {
        console.log("db connected");
    })
    .catch((err) => {
        console.error("Connection error:", err);
       // console.error("Topology description:", err.reason);
    });


const userSchema = mongoose.Schema({
        name:{
            type:String,
            required:true
        },
        email:{
            type:String,
            required:true,
            unique:true,
            validate:function(){
                return eValidator.validate(this.email);
            }
        },
        password:{
            type:String,
            required:true,
            minLength:8
        },
        confirmPassword:{
            type:String,
            minLength:8,
            validate:function(){
                return this.confirmPassword === this.password
            }
        },
        resetToken: {type:String, default:null}, 
        firstLogin: {
            type: Boolean,
            default: true
        }
    })

    userSchema.methods.createResetToken=function(){
        // To generate a new hexadecimal token everytime, we use crypto
        const resetToken = crypto.randomBytes(32).toString("hex");
        this.resetToken = resetToken;
        console.log(this.resetToken);
        return resetToken;
    }
    
    userSchema.methods.resetPasswordHandler = function(password, confirmPassword){
        this.password= password;
        this.confirmPassword= confirmPassword;
        this.resetToken =undefined;
    }

const userModel = mongoose.model('userModel', userSchema);

const userInfo = express.Router();
app.use('/sendUserInfo', userInfo);

userInfo
.route('/sendInfo')
.post(signup);

userInfo
.route('/login')
.post(LoginUser)
.get(checklogin)

userInfo
.route('/logout')
.get(logout)

userInfo
.route('/forgotPassword')
.post(forgotPassword)

userInfo
.route('/resetPassword')
.post(resetPassword)

async function signup(req, res){
    try{
        let dataObj = req.body;
        let existingUser = await userModel.findOne({ email: dataObj.email });
        if (existingUser) {
            return res.status(400).json({ message: "Email already exists. Enter a new email." });
        }
    
    dataObj.firstLogin = true;
        let data = await userModel.create(dataObj);
        //console.log(data);
        return res.json({
            message:"Info sent successfully",
            data:data
        })
    }catch(err){
        console.log(err);
    }
}

async function LoginUser(req, res) {
    try{
        let data = req.body;
        if(data.email){
            let user = await userModel.findOne({email:data.email});
         if(user){
            if(user.password === data.password){
                const uid = user._id;
                //console.log(uid);

                const token = jwt.sign({_id:uid}, JWT_KEY);
                //console.log(token);

                res.cookie('token', token, {httpOnly:true,secure:false, 
                    sameSite: 'Lax'});
                //console.log('Cookies after setting:', res.get('set-cookie'));
                const isFirstLogin = user.firstLogin;
                if (isFirstLogin) {
                    sendMail("login", user);
                    // Update the user's firstLogin field to false
                    user.firstLogin = false;
                    await user.save();
                   // console.log("First login email sent and user updated:", user);  // Debug log
                } 
                return res.json({
                    message :"user has logged in",
                    userDetails : data
                })  
            }
            else{
                return res.json({
                    message:"wrong password"
                })
            }
        }
        else{
            return res.json({
                message:"User not found. Enter correct email"
            })
        }
    
    }else{
        return res.json({
            messsage :"Empty email field"
        })
    }
        }
    catch(err){
        console.log(err);
    }
}

async function checklogin(req, res){
    if(req.cookies.token){
        let isVerified = jwt.verify(req.cookies.token,JWT_KEY )
        if(isVerified){
           const userId = isVerified._id;
          //console.log("userId", userId);

           const user = await userModel.findById(userId);
          //console.log("user", user);
           if(user){
             // console.log("after line 134");
               const userName = user.name; // Extract the username
              // console.log("userName", userName);
               res.json({
                   message:"user has logged in",
                   data:userName
               })
           }
           
            
        }else{
            return res.json({
                message:"Please login first."
            })
        }
    }else {
        return res.json({
            message:"Please login first."
        })
    }
}

function logout(req, res) {
    res.clearCookie('token', '', {httpOnly: true, secure: false, sameSite: 'Lax', path:'/' , maxAge:0});
    res.json({message:"User logout successfully"})
}

async function forgotPassword(req, res){
    let {email, domain} = req.body;
    //console.log(email);
    try{
        const user = await userModel.findOne({email:email});
        if(user){
            const resetToken = user.createResetToken();
            console.log(resetToken);
             let resetPasswordLink = resetToken;
             user.resetToken = resetToken;
             await user.save();
             let obj ={
                resetPasswordLink:resetPasswordLink,
                email:email
            }
            // send email to the user through nodemailer
            sendMail("resetpassword", obj, domain);
            return res.json({
                message: 'Password reset email sent.'
            });
        }
        else{
            return res.json({
                message:"Enter correct email."
            })
        }
    }catch(err){
        return res.json({
            message: err
        })
    }
}

async function resetPassword(req, res){
    try{
        let {password, confirmPassword, token} = req.body;
        console.log("from frontend",password,confirmPassword,token);
        const user = await userModel.findOne({resetToken:token});
         console.log(user);
        if(user){
             // to reset user password in DB
            user.resetPasswordHandler(password, confirmPassword);   
            await user.save();
            return res.json({message:"credentials updated successfully"}); 
        }
        else{
            return res.json({
                message:"User not found"
            })
        }
    }
    catch(err){
        res.json({
            message:err.message
        })
    }
    
}
// (async function createUser(){
//     let users={
//         name :'Raul',
//         email: "abcd@gmail.com",
//         password:"12345678",
//         confirmPassword :"12345678"
//     };
//     let data = await userModel.create(users); // create operation
//     console.log(data);
// })();