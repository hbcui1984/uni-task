export default function(){
	let userprotocol = uni.getStorageSync('userprotocol');
	if(!userprotocol){
		uni.navigateTo({
			url:'uni_modules/uni-agree/pages/uni-agree/uni-agree',
			animationType:"none"
		})
	}
}
